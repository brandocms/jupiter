import { animate, motionValue, frame, cancelFrame } from 'motion'
import { nearestSnap, stretch, unstretch, stretchRate } from './geometry'
import { applyNestedDefaults } from '../../utils/applyDefaults'
import { find, all } from '../Dom/query'
import prefersReducedMotion from '../../utils/prefersReducedMotion'

/**
 * Modulo that centers the result around zero: (-base/2, base/2]
 * Useful for finding shortest distance on a cycle.
 */
function symmetricMod(value, base) {
  let m = value % base
  if (Math.abs(m) > base / 2) {
    m = m > 0 ? m - base : m + base
  }
  return m
}

// Named constants (M5)
const CLONE_BUFFER_MULTIPLIER = 2.5
const CLONE_ITEM_BUDGET = 256
const MIN_CRAWL_SPEED = 0.001
const PING_PONG_PAUSE_MS = 200
const VELOCITY_WINDOW_MS = 150
const SPEED_RAMP_DURATION = 2

// Both markers make an item: data-looper-item, and the older data-panner-item
// still used on many sites. Clones carry whichever marker the original had.
const ITEM_SELECTOR = '[data-looper-item], [data-panner-item]'

/**
 * Looper Module
 *
 * Creates seamless horizontal infinite scrolling carousels with:
 * - Draggable interaction with momentum/inertia
 * - Auto-crawl (continuous scrolling)
 * - Snap-to-item behavior
 * - Next/Previous navigation
 * - Responsive resize handling
 * - Moonwalk integration (play/pause on viewport entry/exit)
 *
 * Optimized Motion.js implementation replacing GSAP Draggable + InertiaPlugin
 */

const DEFAULT_OPTIONS = {
  center: false,
  peek: false, // Centers viewport on the gap between two items (half | full | full | half)
  snap: false, // Set to true to enable snap-to-item behavior
  crawl: true, // Continuous auto-scrolling
  loop: true, // Infinite looping (false for linear scrolling)
  draggable: true, // Enable drag interaction
  endAlignment: 'right', // For non-looping: 'right' = last item at viewport right edge, 'start' = last item at viewport left edge
  minimumMovement: 3, // Pixels for mouse - movement below this is treated as click, above as drag
  touchMinimumMovement: 10, // Pixels for touch - higher threshold for finger imprecision

  // Inertia/throw configuration (when dragging and releasing)
  throwResistance: 325, // Time constant for deceleration (lower = more resistance/faster stop, higher = less resistance/longer glide)
  throwPower: 0.8, // Deceleration curve (0-1, higher = more gradual slowdown)
  throwVelocityMultiplier: 0.8, // Scale velocity for all throws (0.5 = half speed, 2.0 = double)
  snapVelocityMultiplier: 0.8, // Additional scaling for snapped loopers (stacks with throwVelocityMultiplier)

  // Snap animation configuration (when snap: true)
  snapDuration: 0.5, // Duration of snap animation in seconds (0.3-1.0, lower = faster/snappier)
  snapBounce: 0.15, // Spring bounce amount (0-1, 0 = no bounce, higher = more bouncy)

  // Edge spring (loop: false) — a throw past either end keeps its speed, runs
  // past the edge and springs back, instead of gliding in slowly
  edgeStiffness: 260, // Pull back towards the edge (higher = shorter overshoot)
  edgeDamping: 29, // Damping of the pull (29 at 260 is just under critical: one overshoot, no wobble)
  edgeElasticity: 0.55, // Dragging past an end follows the finger with this much give (0 = hard stop at the edge)

  speed: {
    sm: 0.1, // Speed for mobile (multiplier)
    lg: 0.35, // Speed for desktop (multiplier)
  },

  ease: {
    mouseOver: { speed: 0.3, duration: 0.75 },
    mouseOut: { speed: 1, duration: 0.75 },
  },

  // Called when the looper is ready to reveal. Receives (wrapper, loop) args.
  // Override to control the reveal animation yourself. Default fades in the wrapper.
  onReveal: null,

  // Render effects, e.g. [new LooperStack({ preset: 'deck' })]. Each effect
  // decides per looper whether it applies (LooperStack: data-looper-stack).
  effects: [],

  selector: '[data-moonwalk-run="loop"]',
}

/**
 * Create a horizontal looping carousel
 * @param {Object} app - Jupiter application instance
 * @param {Array|NodeList} items - Items to loop
 * @param {Object} config - Configuration options
 * @returns {Object} Loop controller with methods
 */
function horizontalLoop(app, items, config) {
  // Convert to array
  items = Array.from(items)
  config = config || {}

  const shouldLoop = config.loop !== false
  const shouldDrag = config.draggable !== false
  const reducedMotion = prefersReducedMotion() && app?.opts?.respectReducedMotion

  // Container setup
  const center = config.center
  const container =
    center === true
      ? items[0].parentNode
      : (typeof center === 'string' ? document.querySelector(center) : center) ||
        items[0].parentNode

  // State
  let curIndex = 0
  let totalWidth = 0
  let originalItemsWidth = 0 // Width of one cycle, excluding clones
  let pixelsPerSecond = (config.speed || 1) * 100
  let animation = null
  let position = motionValue(0) // Source of truth for position (raw, unbounded)
  const originalItemCount = items.length
  let maxScrollPosition = 0 // For non-looping: max scroll where last item is at right edge

  // Cached measurements
  let widths = []
  const translations = []
  let times = []
  let startX = 0
  let gap = 0 // CSS gap between items
  let offsetLefts = [] // Cache offsetLeft values to avoid layout thrashing
  let containerWidth = 0 // Cache container width to avoid layout reads on every frame
  let itemWrapOffsets = [] // Cache current wrap offset for each item
  let itemsHaveTransforms = false

  // Drag state and cleanup handlers
  let dragState = {}
  let speedRampAnimation = null // Track speed ramp animation
  let inertiaAnimation = null // Track inertia animation
  let snapAnimation = null // Track snap animation
  let navAnimation = null // Track navigation animation (next/previous/toIndex)
  let positionUnsubscribe = null // Track position listener for cleanup
  let indexUnsubscribe = null // Track index display position listener (C3)
  let pingPongTimeout = null // Track ping-pong pause timeout (C4)
  let resumeCrawlGeneration = 0 // Generation counter for resumeCrawl race condition (C7)
  let hoverCleanup = null // Track hover effects cleanup function (C1/C9)
  let startPingPongCrawl = null // Closure-scoped ping-pong starter (M2)
  let indexSetByNav = false // True when curIndex was set by toIndex, cleared on drag

  // Display elements for index/count
  let indexElements = []
  let countElements = []

  // Cache track element reference (M3)
  const trackElement = items[0].parentElement

  /**
   * The element the pointer actually lands on.
   *
   * `trackElement` is what gets translated, so once the carousel has been
   * dragged its box has left the viewport — and with it the `pointerdown`
   * listener, the `touch-action` and the `grab` cursor. The visible row is then
   * made of item boxes with dead gaps between them: pressing a slide still
   * works (the event bubbles up through the track) but pressing between two
   * slides hits nothing. It reads as "drag works until you have dragged".
   *
   * So when `container` is the track itself, the surface moves to the wrapper,
   * which stays put and spans the same visible area. When `center` gave us a
   * separate container it is already stationary and keeps the job.
   */
  const dragSurface =
    (container === trackElement ? config.wrapper : container) || container

  /** Measure first, then add complete cycles only if wrapping needs them. */
  function measureTrack() {
    populateWidths()
    if (!shouldLoop || containerWidth <= 0 || totalWidth <= 0) return

    // Even the widest card must clear the viewport before wrapping backwards.
    let widest = 0
    for (let i = 0; i < originalItemCount; i++) widest = Math.max(widest, widths[i])
    const minRequiredWidth = Math.max(
      containerWidth * CLONE_BUFFER_MULTIPLIER + widest,
      2 * (containerWidth + widest)
    )

    // A long row can wrap its originals without copying the entire DOM.
    // Effects can pull offscreen cards back into view, so retain their buffer.
    const minSets = config.effects?.length ? 3 : 1
    // Limit total DOM growth across resizes. A tiny row can need many cycles
    // to fill a desktop viewport, even with only one or two cards per cycle.
    const maxSets = Math.max(3, 1 + Math.floor(CLONE_ITEM_BUDGET / originalItemCount))
    let sets = items.length / originalItemCount
    let cycleWidth = originalItemsWidth

    // Resize may add more copies. Always clone originals, never past copies.
    while (sets < maxSets && (sets < minSets || totalWidth < minRequiredWidth)) {
      const missing = Math.ceil((minRequiredWidth - totalWidth) / cycleWidth)
      const copies = Math.min(maxSets - sets, Math.max(minSets - sets, 1, missing))
      const batch = document.createDocumentFragment()
      const firstClone = items.length
      for (let set = 0; set < copies; set++) {
        for (let i = 0; i < originalItemCount; i++) {
          const clone = items[i].cloneNode(true)
          clone.setAttribute('data-looper-clone', 'true')
          batch.appendChild(clone)
          items.push(clone)
        }
      }
      trackElement.appendChild(batch)
      if (app?.lazyload?.forceLoad) {
        for (let i = firstClone; i < items.length; i++) app.lazyload.forceLoad(items[i], { reveal: false })
      }
      const previousWidth = totalWidth
      populateWidths()
      if (totalWidth <= previousWidth) break
      cycleWidth = (totalWidth - previousWidth) / copies
      sets += copies
    }
  }

  function contentWidth(el, style = getComputedStyle(el)) {
    return el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  }

  /**
   * Measure and cache all item widths and positions
   * Batched to avoid layout thrashing
   */
  function populateWidths() {
    // The track owns the spacing. The stationary wrapper bounds the visible
    // area even when a max-content track grows as we append copies.
    const trackStyle = getComputedStyle(trackElement)
    gap = parseFloat(trackStyle.columnGap) || 0
    if (trackStyle.columnGap.endsWith('%')) {
      gap *= contentWidth(trackElement, trackStyle) / 100
    }

    items.forEach((el, i) => {
      // Cache offsetLeft for all items (needed for positioning calculations)
      offsetLefts[i] = el.offsetLeft

      if (i >= originalItemCount) {
        widths[i] = widths[i % originalItemCount]
        return
      }

      widths[i] = el.getBoundingClientRect().width
      if (itemsHaveTransforms) {
        const transform = getComputedStyle(el).transform
        translations[i] = transform === 'none' ? 0 : new DOMMatrix(transform).m41
      }
    })

    // Update startX and cache container width
    startX = offsetLefts[0]
    containerWidth = shouldLoop && container === trackElement && config.wrapper
      ? contentWidth(config.wrapper)
      : container.offsetWidth
    const last = items.length - 1
    totalWidth = offsetLefts[last] + widths[last] - startX + gap + (parseFloat(config.paddingRight) || 0)

    originalItemsWidth = items.length > originalItemCount
      ? offsetLefts[originalItemCount] - startX
      : totalWidth

    // Calculate max scroll for non-looping based on endAlignment
    if (!shouldLoop && originalItemCount > 0) {
      if (config.peek) {
        // Peek mode: max scroll where gap after last item is at viewport center
        const lastItemIndex = originalItemCount - 1
        const lastItemRightEdge = offsetLefts[lastItemIndex] + widths[lastItemIndex] - startX
        const viewportCenter = containerWidth / 2
        const idealMaxScroll = lastItemRightEdge + gap / 2 - viewportCenter
        const absoluteMax = lastItemRightEdge - containerWidth
        maxScrollPosition = Math.max(0, Math.min(idealMaxScroll, absoluteMax))
      } else if (config.centerSlide) {
        // Center mode: max scroll is where last item's center is at viewport center
        // But clamped so we don't show empty space
        const lastItemIndex = originalItemCount - 1
        const lastItemCenter = offsetLefts[lastItemIndex] + widths[lastItemIndex] / 2 - startX
        const viewportCenter = containerWidth / 2
        const idealMaxScroll = lastItemCenter - viewportCenter
        // Clamp to ensure last item doesn't go past right edge
        const lastItemRightEdge = offsetLefts[lastItemIndex] + widths[lastItemIndex] - startX
        const absoluteMax = lastItemRightEdge - containerWidth
        maxScrollPosition = Math.max(0, Math.min(idealMaxScroll, absoluteMax))
      } else if (config.endAlignment === 'start') {
        // 'start' alignment: last item can scroll to left edge (traditional behavior)
        const lastItemIndex = originalItemCount - 1
        const lastItemLeftEdge = offsetLefts[lastItemIndex] - startX
        maxScrollPosition = Math.max(0, lastItemLeftEdge)
      } else {
        // 'right' alignment (default): last item's right edge at viewport's right edge
        const lastItemIndex = originalItemCount - 1
        const lastItemRightEdge = offsetLefts[lastItemIndex] + widths[lastItemIndex] - startX
        maxScrollPosition = Math.max(0, lastItemRightEdge - containerWidth)
      }
    }
  }

  /**
   * Calculate snap position for an item (M4 - shared between loop and non-loop paths)
   */
  function populateSnapTimes() {
    const padding = shouldLoop ? parseFloat(getComputedStyle(trackElement).paddingLeft) || 0 : 0
    for (let i = 0; i < items.length; i++) {
      const x = offsetLefts[i] - startX + (translations[i] || 0)
      let adjustment = 0
      if (config.peek) adjustment = widths[i] + gap / 2 - containerWidth / 2
      else if (config.centerSlide) adjustment = (widths[i] - containerWidth) / 2
      times[i] = (x + adjustment - padding) / pixelsPerSecond
    }
  }

  /**
   * Check item positions and wrap when needed
   * Container uses RAW position - items wrap individually when far off-screen
   * @param {number} rawPos - Current raw position value (unbounded)
   */
  function updateItemPositions(rawPos) {
    if (!shouldLoop || totalWidth <= 0) return
    const half = totalWidth / 2
    for (let i = 0; i < items.length; i++) {
      // offsetParent may be the page before the first transform is applied.
      const x = offsetLefts[i] - startX
      const previous = itemWrapOffsets[i]
      let offset = previous
      if (offset === undefined) {
        offset = Math.round((rawPos - x) / totalWidth) * totalWidth
      } else {
        // Keep the existing wrap until well outside the viewport. A direct
        // position.set() can cross many cycles in a single render.
        const distance = x + offset - rawPos
        if (distance < -half) {
          offset += Math.ceil((-half - distance) / totalWidth) * totalWidth
        } else if (distance > half + containerWidth) {
          offset -= Math.ceil((distance - half - containerWidth) / totalWidth) * totalWidth
        }
      }

      if (offset === previous) continue
      itemWrapOffsets[i] = offset
      if (!activeEffects.length) {
        items[i].style.transform = offset ? `translateX(${offset}px)` : 'none'
      }
    }
  }

  /**
   * Render effects (e.g. LooperStack). Each active effect gets a callback for
   * each item and adds to a shared style slot. The core composes the
   * result with the item's wrap offset and writes it once, skipping writes
   * when nothing changed.
   *
   *   item  { el, index, originalIndex, isClone, x, width, wrap }
   *         x is the item's left edge relative to the track's content start
   *         (where the first item rests), after wrapping and scrolling
   *   style { transform, origin, opacity, zIndex, visibility, filter }
   *         transforms from several effects are concatenated (after the wrap
   *         translate), opacities multiplied, the rest is last-write-wins
   *   view  { position, containerWidth, gap }
   */
  let activeEffects = []
  let effectCache = [] // Last written style key per item
  const effectItem = {}
  const effectStyle = {}
  const effectView = {}

  function renderEffects(rawPos) {
    if (!activeEffects.length) return

    effectView.position = rawPos
    effectView.containerWidth = containerWidth
    effectView.gap = gap

    for (let i = 0; i < items.length; i++) {
      const el = items[i]
      const wrap = itemWrapOffsets[i] || 0

      effectItem.el = el
      effectItem.index = i
      effectItem.originalIndex = originalItemCount ? i % originalItemCount : i
      effectItem.isClone = i >= originalItemCount
      effectItem.x = offsetLefts[i] - startX + wrap - rawPos
      effectItem.width = widths[i]
      effectItem.wrap = wrap

      effectStyle.transform = ''
      effectStyle.origin = ''
      effectStyle.opacity = 1
      effectStyle.zIndex = ''
      effectStyle.visibility = ''
      effectStyle.filter = ''

      for (let e = 0; e < activeEffects.length; e++) {
        activeEffects[e].render(effectItem, effectStyle, effectView)
      }

      let transform = wrap !== 0 ? `translateX(${wrap}px)` : ''
      if (effectStyle.transform) {
        transform = transform ? `${transform} ${effectStyle.transform}` : effectStyle.transform
      }
      if (!transform) transform = shouldLoop ? 'none' : ''

      const opacity = effectStyle.opacity < 1 ? effectStyle.opacity.toFixed(3) : ''
      const zIndex = String(effectStyle.zIndex)

      const key = `${transform}|${effectStyle.origin}|${opacity}|${zIndex}|${effectStyle.visibility}|${effectStyle.filter}`
      if (effectCache[i] === key) continue
      effectCache[i] = key

      el.style.transform = transform
      el.style.transformOrigin = effectStyle.origin
      el.style.opacity = opacity
      el.style.zIndex = zIndex
      el.style.visibility = effectStyle.visibility
      el.style.filter = effectStyle.filter
    }
  }

  /**
   * Attach the configured effects to this looper. An effect's attach() returns
   * an instance ({ render, destroy?, renderOnChange? }) or null when it doesn't apply here.
   */
  function attachEffects() {
    const ctx = {
      el: config.looperEl || trackElement,
      track: trackElement,
      wrapper: config.wrapper,
      items,
      config,
      invalidate() {
        effectCache = []
        renderEffects(position.get())
      },
    }

    activeEffects = (config.effects || [])
      .map(effect => {
        try {
          return effect && typeof effect.attach === 'function' ? effect.attach(ctx) : null
        } catch (err) {
          console.error('[Looper] Effect failed to attach', effect, err)
          return null
        }
      })
      .filter(instance => instance && typeof instance.render === 'function')
  }

  function findNearestSnapPoint(target) {
    if (!times.length || !originalItemCount) return target
    const snap = nearestSnap(target, times, originalItemCount, pixelsPerSecond,
      originalItemsWidth, maxScrollPosition, shouldLoop)
    curIndex = snap.index
    return snap.position
  }

  /** @param {boolean} deep Rebuild the track and restore progress after a resize. */
  function refresh(deep = false) {
    const previousSpan = shouldLoop ? originalItemsWidth : maxScrollPosition
    const previousPosition = position.get()

    // A manual refresh can change the visible width just like a window resize.
    // Old wrap offsets are multiples of the old track length.
    if (shouldLoop) itemWrapOffsets = []
    effectCache = []
    measureTrack()
    populateSnapTimes()

    const span = shouldLoop ? originalItemsWidth : maxScrollPosition
    const rebuild = deep || (shouldLoop && span !== previousSpan)
    const wasPlaying = animation?.state === 'running' && animation.speed !== 0
    if (rebuild && animation) animation.stop()

    const progress = previousSpan > 0 ? previousPosition / previousSpan : shouldLoop ? 1 : 0
    const restored = rebuild ? progress * span : previousPosition
    if (restored !== previousPosition) position.set(restored)

    // Position changes paint linear rows synchronously. A looping row may
    // already have a pending frame, so replace that with one immediate paint.
    if (shouldLoop && !continuousEffects) cancelFrame(renderPosition)
    if (shouldLoop || restored === previousPosition) renderPosition()
    if (!rebuild) return

    if (config.snap && !config.crawl) {
      const snap = findNearestSnapPoint(restored)
      const target = shouldLoop ? snap : Math.max(0, Math.min(snap, maxScrollPosition))
      animate(position, target, { duration: 0.3, ease: 'easeOut' })
    }

    if (config.crawl && !reducedMotion) {
      const end = totalWidth - containerWidth
      animation = shouldLoop
        ? startLoopAnimation()
        : animate(position, end, { duration: end / pixelsPerSecond, ease: 'linear' })
      if (!wasPlaying) animation.pause()
    }
    updateIndexDisplay()
  }

  /**
   * Update the slide index display elements
   */
  function updateIndexDisplay() {
    if (indexElements.length === 0) return
    const displayIndex =
      (((curIndex % originalItemCount) + originalItemCount) % originalItemCount) + 1 // 1-based, handle negative
    indexElements.forEach(el => {
      el.textContent = displayIndex
    })
  }

  /**
   * Create and start the crawl animation loop
   * Animates the position motionValue (frame.render loop applies to DOM)
   */
  function startLoopAnimation() {
    if (!shouldLoop || !config.crawl) return null

    const duration = originalItemsWidth / pixelsPerSecond
    const currentPos = position.get()
    // Reversed: crawl backwards (right-to-left), Normal: crawl forward (left-to-right)
    const target = config.reversed
      ? currentPos - originalItemsWidth
      : currentPos + originalItemsWidth

    // Animate the position motionValue
    // frame.render loop will apply raw position to container and wrap items
    animation = animate(position, target, {
      duration,
      repeat: Infinity,
      ease: 'linear',
    })

    return animation
  }

  let continuousEffects = false

  function renderPosition() {
    const current = position.get()
    trackElement.style.transform = `translateX(${-current}px)`
    updateItemPositions(current)
    renderEffects(current)
  }

  /**
   * Initialize the loop animation
   */
  function init() {
    // Inject CSS for drag pointer-events (H3) - once per page
    if (!document.getElementById('looper-drag-style')) {
      const style = document.createElement('style')
      style.id = 'looper-drag-style'
      style.textContent = `.looper-dragging :is(${ITEM_SELECTOR}) { pointer-events: none; }`
      document.head.appendChild(style)
    }

    // Check before wrapping adds its own translations.
    itemsHaveTransforms = items.some(item => getComputedStyle(item).transform !== 'none')
    measureTrack()
    populateSnapTimes()

    // Warn if [data-looper] has overflow-x: clip — this clips wrapped items
    // whose individual translateX positions fall outside the container's bounds,
    // even when they are visually positioned within the viewport.
    // Apply overflow-x: clip on a parent element instead.
    const containerOverflow = getComputedStyle(trackElement).overflowX
    if (containerOverflow === 'clip') {
      console.warn(
        `[Looper] [data-looper] has overflow-x: clip which will hide looped items. Apply overflow-x: clip on a parent wrapper element instead.`,
        trackElement
      )
    }

    // Set initial container position
    trackElement.style.willChange = 'transform'

    // Start one cycle in, with the first card at the leading edge.
    if (shouldLoop && !config.centerSlide) {
      position.set(originalItemsWidth)
    }

    // Create animation by animating the position motionValue
    // Skip crawl entirely when reduced motion is preferred (H4)
    if (shouldLoop && config.crawl && !reducedMotion) {
      // Create initial animation (paused)
      animation = startLoopAnimation()
      animation.pause()
    } else if (!shouldLoop && config.crawl && !reducedMotion) {
      // Non-looping: ping-pong animation (crawl to end, reverse to start)
      // Use maxScrollPosition (last item at right edge) instead of totalWidth
      const duration = maxScrollPosition / pixelsPerSecond

      // Create a ping-pong crawl animation
      startPingPongCrawl = function pingPongCrawl(fromStart = true) {
        const currentPos = position.get()
        const target = fromStart ? maxScrollPosition : 0
        const remainingDist = Math.abs(target - currentPos)
        const remainingDuration = remainingDist / pixelsPerSecond

        // Use easeInOut for smooth acceleration and deceleration at boundaries
        // This creates a natural "bounce back" feel at the edges
        animation = animate(position, target, {
          duration: remainingDuration,
          ease: [0.4, 0.0, 0.2, 1], // Custom cubic-bezier for smooth ease-in-out
        })

        // When reaching the end, reverse direction
        animation.then(() => {
          // Brief pause at boundary for visual clarity
          pingPongTimeout = setTimeout(() => {
            if (animation && animation.speed !== 0) {
              pingPongCrawl(!fromStart)
            }
          }, PING_PONG_PAUSE_MS)
        })
      }

      // Create initial animation (starts paused)
      animation = animate(position, maxScrollPosition, {
        duration,
        ease: 'linear',
      })
      animation.pause()
    }

    // Setup drag if enabled
    if (shouldDrag) {
      setupDrag()
    }

    // Setup hover effects (skip in reduced motion - H4)
    if (!reducedMotion) {
      setupHoverEffects()
    }

    // Setup slide index/count display elements
    if (config.wrapper) {
      indexElements = Array.from(config.wrapper.querySelectorAll('[data-looper-slide-index]'))
      countElements = Array.from(config.wrapper.querySelectorAll('[data-looper-slide-count]'))

      if (countElements.length > 0) {
        countElements.forEach(el => {
          el.textContent = originalItemCount
        })
      }

      // Only setup real-time index tracking if display elements exist
      if (indexElements.length > 0) {
        updateIndexDisplay()

        // Update display in real-time as position changes
        let lastDisplayedIndex = -1
        const updateIndexOnChange = () => {
          // Find closest slide to current position
          const closest = closestIndex(false)

          // Only update DOM if index changed (avoid thrashing)
          if (closest !== lastDisplayedIndex) {
            lastDisplayedIndex = closest
            const displayIndex = closest + 1
            indexElements.forEach(el => {
              el.textContent = displayIndex
            })
          }
        }

        // Update index display whenever position changes (closestIndex normalizes internally)
        indexUnsubscribe = position.on('change', updateIndexOnChange)
      }
    }

    attachEffects()

    // Center mode starts at the middle slide. Peek mode (which also sets
    // centerSlide) starts at the first slide: the viewport centres on the gap
    // after item 0, so the first item is the first full card
    if (config.centerSlide && originalItemCount > 0) {
      const startIndex = config.peek ? 0 : Math.floor(originalItemCount / 2)
      const targetTime = times[startIndex]
      let initialPos = targetTime * pixelsPerSecond

      // Clamp for non-looping
      if (!shouldLoop) {
        initialPos = Math.max(0, Math.min(initialPos, maxScrollPosition))
      }

      position.set(initialPos)
      curIndex = startIndex
      updateIndexDisplay()
    }

    renderPosition()
    // The Motion render step deduplicates a stable callback. No frame is kept
    // alive for idle rows, except for custom effects that depend on the clock.
    continuousEffects = shouldLoop && activeEffects.some(effect => !effect.renderOnChange)
    if (continuousEffects) {
      frame.render(renderPosition, true)
    } else if (shouldLoop) {
      positionUnsubscribe = position.on('change', () => frame.render(renderPosition))
    } else {
      positionUnsubscribe = position.on('change', renderPosition)
    }

    // Listen for resize events
    window.addEventListener('APPLICATION:RESIZE', handleResize)
  }

  /**
   * Handle window resize
   */
  function handleResize(e) {
    // Only refresh if width actually changed
    if (e.detail && !e.detail.widthChanged) {
      return
    }

    refresh(true)
  }

  /**
   * Setup pointer-based drag interaction
   * Replaces GSAP Draggable with optimized pointer events
   */
  function setupDrag() {
    let activePointer = null
    let dragListeners = null
    let startX = 0
    let startY = 0
    let startPosition = 0
    let velocityTracker = [] // Track recent movements for velocity calculation
    let hasDragged = false // Did movement exceed minimumMovement threshold?
    let stoppedAnimation = false // Was an animation stopped by this pointer down? (tap-to-stop)
    let resumeTimeout = null // Delayed crawl resume after tap-to-stop
    let activeMinimumMovement = config.minimumMovement // Adjusted per pointer type (touch vs mouse)

    function swallowClick(e) {
      e.preventDefault()
      e.stopPropagation()
    }

    function clearClickGuard() {
      dragSurface.removeEventListener('click', swallowClick, true)
    }

    function releaseDrag() {
      if (activePointer === null) return
      dragListeners.abort()
      dragListeners = null
      if (dragSurface.hasPointerCapture?.(activePointer)) {
        dragSurface.releasePointerCapture(activePointer)
      }
      activePointer = null
      dragSurface.style.cursor = 'grab'
      trackElement.classList.remove('looper-dragging')
    }

    /**
     * Calculate velocity from recent pointer movements
     * Uses weighted average of last few movements
     * @returns {number} Velocity in pixels per second
     */
    function getVelocity() {
      if (velocityTracker.length < 2) return 0

      // Use last 6 movements for smoothing
      const recent = velocityTracker.slice(-6)
      let totalVelocity = 0
      let totalWeight = 0

      for (let i = 1; i < recent.length; i++) {
        const prev = recent[i - 1]
        const curr = recent[i]
        const deltaX = curr.x - prev.x
        const deltaTime = curr.time - prev.time

        if (deltaTime > 0) {
          // Weight more recent movements higher
          const weight = i / recent.length
          const velocity = (deltaX / deltaTime) * 1000 // Convert to px/second
          totalVelocity += velocity * weight
          totalWeight += weight
        }
      }

      return totalWeight > 0 ? totalVelocity / totalWeight : 0
    }

    /**
     * Handle pointer down - start drag
     */
    function onPointerDown(e) {
      if (e.button !== 0 || activePointer !== null) return
      clearClickGuard()

      // The drag surface is the wrapper, and next/previous buttons live inside
      // it — pressing one must not also arm a drag, or the tap that follows
      // snaps the row on top of the navigation the button just did. Slides are
      // deliberately not exempt: a slide may be a link and still be draggable.
      // `[data-looper-no-drag]` opts anything else in the wrapper out.
      if (
        e.target.closest &&
        e.target.closest('[data-panner-next], [data-panner-previous], [data-looper-no-drag]')
      ) {
        return
      }

      activePointer = e.pointerId
      indexSetByNav = false
      startX = e.clientX
      startY = e.clientY
      // Grabbed past an end (mid-bounce): continue from the drag distance that
      // shows the row there, or the rubber band would jump
      startPosition = shouldLoop ? position.get() : unstretch(position.get(), maxScrollPosition, containerWidth || container.offsetWidth, config.edgeElasticity)
      velocityTracker = [{ x: e.clientX, time: e.timeStamp }]
      hasDragged = false // Reset - will be set true if movement exceeds threshold

      // Use higher threshold for touch to prevent accidental drags from finger imprecision
      activeMinimumMovement = e.pointerType === 'touch'
        ? config.touchMinimumMovement
        : config.minimumMovement

      // Stop autoplay on user interaction
      if (loopController && loopController.stopAutoplay) {
        loopController.stopAutoplay()
      }

      // Cancel any pending resume from a previous tap-to-stop
      clearTimeout(resumeTimeout)

      // Detect if we're stopping a running animation (tap-to-stop)
      stoppedAnimation = !!(
        inertiaAnimation ||
        snapAnimation ||
        (animation && animation.speed !== 0) ||
        speedRampAnimation
      )

      // Stop any ongoing animations
      if (inertiaAnimation) {
        inertiaAnimation.stop()
        inertiaAnimation = null
      }
      if (snapAnimation) {
        snapAnimation.stop()
        snapAnimation = null
      }
      if (animation) {
        animation.stop()
        animation = null
      }
      if (speedRampAnimation) {
        speedRampAnimation.stop()
        speedRampAnimation = null
      }

      // For mouse: prevent default to stop native drag behavior on links/images
      // For touch: don't preventDefault here — we need the browser to be able to scroll
      // if the gesture turns out to be vertical. CSS touch-action: pan-y handles horizontal.
      if (e.pointerType === 'mouse') {
        e.preventDefault()
      }

      dragListeners = new AbortController()
      const { signal } = dragListeners
      window.addEventListener('pointermove', onPointerMove, { passive: false, capture: true, signal })
      window.addEventListener('pointerup', finishDrag, { capture: true, signal })
      window.addEventListener('pointercancel', finishDrag, { capture: true, signal })
      window.addEventListener('blur', finishDrag, { signal })
      if (e.pointerType === 'mouse') {
        window.addEventListener('pointerover', checkMouseRelease, { capture: true, signal })
        dragSurface.addEventListener('lostpointercapture', finishDrag, { signal })
      }
    }

    // A release outside the browser can leave us without a pointerup. Check
    // before using the returning mouse's coordinates for position or velocity.
    function checkMouseRelease(e) {
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) {
        finishDrag(e)
        return true
      }
      return false
    }

    function onPointerMove(e) {
      if (e.pointerId !== activePointer || checkMouseRelease(e)) return

      const currentX = e.clientX
      const currentTime = e.timeStamp

      // Axis locking: when movement first exceeds threshold, check if primarily
      // horizontal or vertical. If vertical, abort drag and let the browser scroll.
      if (!hasDragged) {
        const deltaX = Math.abs(currentX - startX)
        const deltaY = Math.abs(e.clientY - startY)
        const maxDelta = Math.max(deltaX, deltaY)

        // Wait until enough movement to decide
        if (maxDelta < activeMinimumMovement) return

        // If clearly vertical, abort — release pointer and let browser scroll.
        // Bias toward carousel interaction: vertical must be 1.2x horizontal to abort.
        if (deltaY > deltaX * 1.2) {
          releaseDrag()
          // Resume crawl if we stopped it on pointerdown
          if (stoppedAnimation && config.crawl) {
            resumeCrawl()
          }
          return
        }

        // Capture only committed drags so clicks still target the original link.
        hasDragged = true
        if (e.pointerType === 'mouse') {
          try {
            dragSurface.setPointerCapture(e.pointerId)
          } catch {
            // Capture can fail if the pointer has already left the document.
            // Window listeners still cover the release or re-entry.
          }
        }
        dragSurface.style.cursor = 'grabbing'
        trackElement.classList.add('looper-dragging')
      }

      // Prevent default only for actual drags (not clicks)
      e.preventDefault()

      // Track for velocity calculation
      velocityTracker.push({ x: currentX, time: currentTime })

      // Keep only recent movements
      while (velocityTracker.length > 0 && currentTime - velocityTracker[0].time > VELOCITY_WINDOW_MS) {
        velocityTracker.shift()
      }

      // Calculate drag delta and new position
      const deltaX = startX - currentX
      const newPosition = startPosition + deltaX

      // Update position motionValue
      // frame.render loop applies raw position to container
      if (shouldLoop) {
        // For looping, position grows freely - items wrap as groups
        position.set(newPosition)
      } else {
        // For non-looping, past either end the row gives with resistance
        position.set(stretch(newPosition, maxScrollPosition, containerWidth || container.offsetWidth, config.edgeElasticity))
      }
    }

    function finishDrag(e) {
      if (e.type !== 'blur' && e.pointerId !== activePointer) return
      if (e.type === 'lostpointercapture' && e.target !== dragSurface) return
      releaseDrag()

      // Only a real pointerup can generate a click. If it happens outside the
      // window, remove the guard before the next unrelated click.
      if (hasDragged && e.type === 'pointerup') {
        dragSurface.addEventListener('click', swallowClick, { capture: true, once: true })
        setTimeout(clearClickGuard, 0)
      }

      // If this was a click (not a drag):
      // - If we stopped a running animation, silently stop (like native iOS scroll tap-to-stop)
      //   then resume crawl after a delay so it doesn't feel jittery
      // - Otherwise, forward the click to the element under the pointer
      if (!hasDragged) {
        if (e.type !== 'pointerup') {
          if (stoppedAnimation && config.crawl) resumeCrawl()
          return
        }
        if (!stoppedAnimation) {
          const clickedElement = document.elementFromPoint(e.clientX, e.clientY)
          if (clickedElement) {
            clickedElement.click()
          }
        }
        if (stoppedAnimation && config.crawl) {
          clearTimeout(resumeTimeout)
          resumeTimeout = setTimeout(() => resumeCrawl(), 5000)
        }
        return
      }

      // A captured release keeps the throw. After losing focus or missing
      // the release, settle without replaying an old flick on re-entry.
      const last = velocityTracker[velocityTracker.length - 1]
      const released = e.type === 'pointerup' || e.type === 'pointercancel'
      let velocity = released && e.timeStamp - last.time <= VELOCITY_WINDOW_MS ? getVelocity() : 0
      const overallDelta = last.x - startX

      // Sanity check: velocity direction must match overall drag direction.
      if (overallDelta > 0 && velocity < 0) velocity = 0
      if (overallDelta < 0 && velocity > 0) velocity = 0

      // Released past an end: always spring back to it, whatever the velocity
      if (!shouldLoop && outOfBounds(position.get())) {
        inertiaAnimation = throwPastEdge(-velocity * config.throwVelocityMultiplier)
        inertiaAnimation
          .then(() => {
            inertiaAnimation = null
            updateIndexDisplay()
          })
          .catch(() => { inertiaAnimation = null })
        return
      }

      // If snap is enabled, always use it (GSAP-style: snap modifies inertia target)
      // Otherwise use old logic: inertia if velocity, or resume crawl
      if (config.snap) {
        snapToNearest(velocity)
      } else if (Math.abs(velocity) > 1) {
        startInertia(velocity)
      } else if (config.crawl) {
        resumeCrawl()
      }
    }

    /**
     * Start inertia animation with momentum
     * Uses Motion's inertia type for physics-based deceleration
     * @param {number} velocity - Initial velocity in pixels per second
     */
    function startInertia(velocity) {
      // Read current position from motionValue
      const currentPos = position.get()

      // Calculate inertia velocity accounting for direction
      // Cursor velocity and position velocity are OPPOSITE:
      // - Drag left (cursor decreases) = scroll right (position increases)
      // - Drag right (cursor increases) = scroll left (position decreases)
      // Note: This is ALWAYS opposite, regardless of reversed setting
      // (reversed only affects auto-crawl, not drag)
      // Apply velocity multiplier for tuning throw feel
      // Reduce inertia when reduced motion is preferred (H4)
      const velocityMultiplier = reducedMotion ? config.throwVelocityMultiplier * 0.3 : config.throwVelocityMultiplier
      const motionVelocity = -velocity * velocityMultiplier

      // A throw that would land past either end springs off the edge instead
      if (!reducedMotion && throwsPastEdge(currentPos, motionVelocity)) {
        inertiaAnimation = throwPastEdge(motionVelocity)
        inertiaAnimation
          .then(() => { inertiaAnimation = null })
          .catch(() => { inertiaAnimation = null })
        return
      }

      // Estimate target for Motion.js (it recomputes internally for type: 'inertia',
      // but we pass a reasonable target to avoid a zero-distance animation)
      const power = config.throwPower
      const estimatedDistance = power * motionVelocity
      const targetPos = currentPos + estimatedDistance

      // Animate position motionValue with inertia
      inertiaAnimation = animate(position, targetPos, {
        type: 'inertia',
        velocity: motionVelocity,
        power,
        timeConstant: config.throwResistance,
        restSpeed: 10,
        restDelta: 0.5,
        // For non-looping, add boundaries (last item at right edge)
        ...(shouldLoop
          ? {}
          : {
              min: 0,
              max: maxScrollPosition,
              bounceStiffness: 300,
              bounceDamping: 30,
            }),
      })

      // When inertia completes
      inertiaAnimation
        .then(() => {
          inertiaAnimation = null
          if (config.crawl) {
            resumeCrawl()
          }
        })
        .catch(() => {
          inertiaAnimation = null
        })
    }

    function outOfBounds(pos) {
      return pos > maxScrollPosition || pos < 0
    }

    /**
     * Whether a throw would come to rest past either end of a non-looping row.
     * Uses Motion's own inertia arithmetic: it rests at origin + power * velocity.
     */
    function throwsPastEdge(currentPos, motionVelocity) {
      if (shouldLoop) return false
      if (outOfBounds(currentPos)) return true
      const ideal = currentPos + config.throwPower * motionVelocity
      return ideal > maxScrollPosition || ideal < 0
    }

    /**
     * Throw into an end of a non-looping row: keep the speed, reach the edge,
     * run past it and spring back.
     *
     * The plain inertia animations clamp their target to the row (snap via
     * `modifyTarget`), and Motion then rescales the whole throw to that shorter
     * distance — so a hard throw near the end crawled the last stretch on the
     * exponential tail, two seconds of it. Motion's own `min`/`max` bounce
     * cannot help: the clamped target never reaches the boundary, and its
     * spring is handed a velocity in px/ms rather than px/s (see the TODO in
     * motion-dom's inertia generator), so it barely overshoots when it does.
     *
     * Motion's inertia is closed-form — x(t) = target - A·e^(-t/τ), with
     * A = power · velocity and target = origin + A — so the moment it crosses
     * the edge, and its speed there, are known up front. Phase one is a tween
     * to the edge whose easing *is* that curve; phase two a spring to the edge
     * starting at that speed, which carries it past and back.
     *
     * Not a listener on the value: starting the spring from inside the decay's
     * own `change` notification left the value NaN (the decay was mid-frame),
     * and the row froze with every later drag computing from NaN.
     *
     * Returns Motion-like controls — `stop()` and a thenable — so
     * `onPointerDown` interrupts it like any other animation.
     */
    function throwPastEdge(motionVelocity) {
      const origin = position.get()
      // Already past an end (released mid-stretch): back to that end, starting
      // at the speed the row is actually moving on screen — the pointer's,
      // slowed by the rubber band.
      const outside = outOfBounds(origin)
      const edge = outside
        ? (origin > maxScrollPosition ? maxScrollPosition : 0)
        : (motionVelocity > 0 ? maxScrollPosition : 0)
      findNearestSnapPoint(edge) // lands on the last (or first) item: keep the index in step

      const tau = config.throwResistance // ms
      const amplitude = config.throwPower * motionVelocity
      const beyond = origin + amplitude - edge // how far past the edge the decay would rest
      // Time (ms) the decay takes to reach the edge, and its speed there (px/s)
      const tEdge = outside ? 0 : Math.max(0, -tau * Math.log(beyond / amplitude))
      const edgeVelocity = outside
        ? motionVelocity * stretchRate(origin, maxScrollPosition, containerWidth || container.offsetWidth, config.edgeElasticity)
        : (beyond / tau) * 1000

      let current = null
      let stopped = false
      let resolve
      const done = new Promise(r => { resolve = r })

      const bounce = () => {
        if (stopped) return
        current = animate(position, edge, {
          type: 'spring',
          velocity: edgeVelocity,
          stiffness: config.edgeStiffness,
          damping: config.edgeDamping,
          restSpeed: 10,
          restDelta: 0.5,
        })
        current.then(resolve, resolve)
      }

      if (tEdge < 1 || edge === origin) {
        bounce()
      } else {
        const span = edge - origin
        current = animate(position, edge, {
          duration: tEdge / 1000,
          // The decay's own curve, normalised to 0..1 over the way to the edge
          ease: p => (amplitude * (1 - Math.exp((-p * tEdge) / tau))) / span,
        })
        current.then(bounce, () => {})
      }

      return {
        stop() {
          stopped = true
          current?.stop()
          resolve()
        },
        then: (onResolve, onReject) => done.then(onResolve, onReject),
        catch: onReject => done.catch(onReject),
      }
    }

    /**
     * Snap to nearest item with animation
     * Uses Motion's native inertia with modifyTarget for natural physics + snap
     * @param {number} velocity - Optional cursor velocity for inertia-based snapping
     */
    function snapToNearest(velocity = 0) {
      const currentPos = position.get()

      // After a missed release there is no reliable velocity. Motion skips
      // inertia for a zero-distance throw, so animate directly to the snap.
      if (reducedMotion || velocity === 0) {
        const snapPos = findNearestSnapPoint(currentPos)
        const clampedPos = shouldLoop ? snapPos : Math.max(0, Math.min(snapPos, maxScrollPosition))
        snapAnimation = animate(position, clampedPos, {
          duration: 0.15,
          ease: 'easeOut',
        })
        snapAnimation
          .then(() => {
            snapAnimation = null
            updateIndexDisplay()
            if (config.crawl) resumeCrawl()
          })
          .catch(() => { snapAnimation = null })
        return
      }

      // Apply both velocity multipliers for snapped loopers
      const motionVelocity =
        -velocity * config.throwVelocityMultiplier * config.snapVelocityMultiplier

      // A throw that would land past either end springs off the edge instead
      if (throwsPastEdge(currentPos, motionVelocity)) {
        snapAnimation = throwPastEdge(motionVelocity)
        snapAnimation
          .then(() => {
            snapAnimation = null
            updateIndexDisplay()
          })
          .catch(() => { snapAnimation = null })
        return
      }

      // Calculate ideal inertia target (Motion will recalculate, but we need a non-zero animation)
      // This ensures Motion starts the inertia physics
      const idealTarget =
        currentPos + motionVelocity * config.throwPower * (config.throwResistance / 1000)

      // Use Motion's native inertia animation with modifyTarget
      // This gives us identical physics to non-snapped, but snaps to nearest item
      snapAnimation = animate(position, idealTarget, {
        type: 'inertia',
        velocity: motionVelocity,
        power: config.throwPower,
        timeConstant: config.throwResistance,
        modifyTarget: target => {
          const snapPos = findNearestSnapPoint(target)
          // For non-looping, clamp snap position to valid range
          if (!shouldLoop) {
            return Math.max(0, Math.min(snapPos, maxScrollPosition))
          }
          return snapPos
        },
        restSpeed: 10,
        restDelta: 0.5,
        // For non-looping, add boundaries to prevent overshooting
        ...(shouldLoop
          ? {}
          : {
              min: 0,
              max: maxScrollPosition,
              bounceStiffness: 300,
              bounceDamping: 30,
            }),
      })

      // Resume crawl after snap
      snapAnimation
        .then(() => {
          snapAnimation = null
          // Update display to reflect landed position
          updateIndexDisplay()
          if (config.crawl) {
            resumeCrawl()
          }
        })
        .catch(err => {
          snapAnimation = null
        })
    }

    /**
     * Resume crawl animation after drag/inertia
     * Reads current position and resumes infinite loop
     */
    function resumeCrawl() {
      if (!config.crawl || reducedMotion) return

      // Increment generation to invalidate any pending .then() callbacks (C7)
      const generation = ++resumeCrawlGeneration

      // Stop any existing animations
      if (animation) {
        animation.stop()
      }
      if (speedRampAnimation) {
        speedRampAnimation.stop()
        speedRampAnimation = null
      }

      // Read current position from motionValue
      const currentPos = position.get()

      // Calculate position within current cycle (using originalItemsWidth)
      // Use proper modulo for negative positions (dragging right/backward)
      const cyclePos = ((currentPos % originalItemsWidth) + originalItemsWidth) % originalItemsWidth
      // For reversed carousels, remaining distance to complete cycle backward is cyclePos (C6)
      const remainingDist = config.reversed
        ? (cyclePos || originalItemsWidth)
        : (originalItemsWidth - cyclePos)
      const remainingDuration = remainingDist / pixelsPerSecond

      // Animate position to complete this cycle
      // Reversed: move backwards, Normal: move forward
      const targetPos = config.reversed ? currentPos - remainingDist : currentPos + remainingDist
      animation = animate(position, targetPos, {
        duration: remainingDuration,
        ease: 'linear',
      })

      // When cycle completes, restart infinite loop
      animation.then(() => {
        // Check generation to avoid stale .then() callbacks (C7)
        if (generation !== resumeCrawlGeneration) return

        // Capture current speed before replacing animation
        const currentSpeed = animation.speed

        // Create new infinite loop animation
        const currentPos = position.get()
        // Reversed: crawl backwards, Normal: crawl forward
        const target = config.reversed
          ? currentPos - originalItemsWidth
          : currentPos + originalItemsWidth
        animation = animate(position, target, {
          duration: originalItemsWidth / pixelsPerSecond,
          repeat: Infinity,
          ease: 'linear',
        })

        // Inherit the current speed from the ramp
        animation.speed = currentSpeed

        // If speed ramp is still running, re-target it to continue ramping the new animation
        if (speedRampAnimation) {
          speedRampAnimation.stop()
          // Calculate remaining ramp duration based on current speed
          const rampProgress = (currentSpeed - MIN_CRAWL_SPEED) / (1 - MIN_CRAWL_SPEED)
          const remainingRampDuration = SPEED_RAMP_DURATION * (1 - rampProgress)

          speedRampAnimation = animate(
            animation,
            { speed: 1 },
            { duration: remainingRampDuration, ease: 'easeIn' }
          )
        }
      })

      // Start at nearly-stopped speed and ramp up to full speed
      // Use MIN_CRAWL_SPEED instead of 0 to keep animation running (speed = 0 completely pauses)
      animation.speed = MIN_CRAWL_SPEED
      speedRampAnimation = animate(animation, { speed: 1 }, { duration: SPEED_RAMP_DURATION, ease: 'easeIn' })
    }

    // Set up touch-action CSS for proper touch handling
    dragSurface.style.touchAction = 'pan-y' // Allow vertical scroll, prevent horizontal

    // Add pointer down listener
    dragSurface.style.cursor = 'grab'
    dragSurface.addEventListener('pointerdown', onPointerDown)

    // Store cleanup function
    dragState = {
      cleanup: () => {
        dragSurface.removeEventListener('pointerdown', onPointerDown)
        releaseDrag()
        clearClickGuard()
        clearTimeout(resumeTimeout)
      },
    }
  }

  /**
   * Setup hover slow-down effects using event delegation on container (H1/C1/C5)
   * Single listener pair on container covers all items including future clones
   */
  function setupHoverEffects() {
    if (!config.crawl || !animation) return

    // Speed is always positive - direction is baked into animation
    const targetSpeed = 1
    const hoverSpeed = config.ease.mouseOver.speed

    // Track hover animations to prevent accumulation
    let hoverAnimation = null

    function onMouseEnter(e) {
      if (!animation) return
      if (!e.target.closest(ITEM_SELECTOR)) return

      if (hoverAnimation) {
        hoverAnimation.stop()
      }

      hoverAnimation = animate(
        animation,
        { speed: hoverSpeed },
        { duration: config.ease.mouseOver.duration, ease: 'easeOut' }
      )
    }

    function onMouseLeave(e) {
      if (!animation) return
      if (!e.target.closest(ITEM_SELECTOR)) return

      if (hoverAnimation) {
        hoverAnimation.stop()
      }

      hoverAnimation = animate(
        animation,
        { speed: targetSpeed },
        { duration: config.ease.mouseOut.duration, ease: 'easeOut' }
      )
    }

    container.addEventListener('mouseenter', onMouseEnter, true)
    container.addEventListener('mouseleave', onMouseLeave, true)

    // Return cleanup function (C1/C9)
    hoverCleanup = () => {
      if (hoverAnimation) {
        hoverAnimation.stop()
        hoverAnimation = null
      }
      container.removeEventListener('mouseenter', onMouseEnter, true)
      container.removeEventListener('mouseleave', onMouseLeave, true)
    }
  }

  /**
   * Find closest index based on current position
   * @param {boolean} setCurrent - Whether to update curIndex
   * @returns {number} Closest item index
   */
  function closestIndex(setCurrent = false) {
    if (!times || times.length === 0) return 0

    // If curIndex was set by toIndex (nav button), trust it.
    // Position-based lookup fails when maxScrollPosition clamps positions
    // too close together to distinguish items.
    if (indexSetByNav) return curIndex

    // Use bounded position to find what's actually visible
    const currentPos = position.get()

    // For looping, use bounded position; for non-looping, use direct position
    let currentTime
    if (shouldLoop) {
      const boundedCurrentPos =
        ((currentPos % originalItemsWidth) + originalItemsWidth) % originalItemsWidth
      currentTime = boundedCurrentPos / pixelsPerSecond
    } else {
      currentTime = currentPos / pixelsPerSecond
    }

    let closest = 0
    let closestDist = Infinity
    const duration = shouldLoop ? originalItemsWidth / pixelsPerSecond : 0

    // Only check original items, not clones
    for (let i = 0; i < originalItemCount; i++) {
      const time = times[i]
      const dist = shouldLoop
        ? Math.abs(symmetricMod(time - currentTime, duration))
        : Math.abs(time - currentTime)

      if (dist < closestDist) {
        closestDist = dist
        closest = i
      }
    }

    if (setCurrent) {
      curIndex = closest
    }

    return closest
  }

  /**
   * Animate to a specific index
   * @param {number} index - Target index
   * @param {Object} vars - Animation options (duration, easing, etc.)
   */
  function toIndex(index, vars = {}) {
    vars = vars || {}

    if (!times || times.length === 0) return

    // Calculate target index with shortest path for looping
    let targetIndex = index

    if (shouldLoop) {
      // Always go in shortest direction
      // IMPORTANT: Use originalItemCount, not items.length (which includes clones)
      const length = originalItemCount
      if (Math.abs(index - curIndex) > length / 2) {
        targetIndex = index + (index > curIndex ? -length : length)
      }
      targetIndex = ((targetIndex % length) + length) % length
    } else {
      // Clamp to valid indices for non-looping (use originalItemCount, not items.length)
      targetIndex = Math.max(0, Math.min(index, originalItemCount - 1))
    }

    // Get target position
    const targetTime = times[targetIndex]
    let targetPos = targetTime * pixelsPerSecond

    // For looping, normalize target to be close to current position
    // This ensures we take the shortest path and don't cross boundaries unnecessarily
    if (shouldLoop) {
      const currentPos = position.get()

      // Find which cycle the current position is in
      // This handles cases where position has drifted to -4800 or +9600 etc.
      const currentCycle = Math.floor(currentPos / originalItemsWidth)

      let minDist = Infinity
      let bestCandidate = targetPos

      // Check cycles around the current cycle (not around cycle 0)
      for (let offset = -1; offset <= 1; offset++) {
        const candidate = targetPos + (currentCycle + offset) * originalItemsWidth
        const dist = Math.abs(candidate - currentPos)
        if (dist < minDist) {
          minDist = dist
          bestCandidate = candidate
        }
      }

      targetPos = bestCandidate
    } else {
      // For non-looping, clamp target position to valid range [0, maxScrollPosition]
      // This ensures first item stays at left edge and last item at right edge
      targetPos = Math.max(0, Math.min(targetPos, maxScrollPosition))
    }

    // Update current index
    curIndex = targetIndex
    indexSetByNav = true

    // Update display immediately
    updateIndexDisplay()

    // Animate to target
    const duration = vars.duration !== undefined ? vars.duration : 0.85
    const ease = vars.ease || 'easeInOut'

    // Track navigation animation to prevent sync interference
    navAnimation = animate(position, targetPos, {
      duration,
      ease,
    })

    // Clear navAnimation when done
    navAnimation
      .then(() => {
        navAnimation = null
      })
      .catch(() => {
        navAnimation = null
      })

    return navAnimation
  }

  /**
   * Public API
   */
  let autoplayTimer = null

  const loopController = {
    position,
    get animation() { return animation },
    items,
    get times() { return times },
    isReversed: config.reversed,
    isLooping: shouldLoop,

    /** Active render effect instances on this looper */
    get effects() { return activeEffects.slice() },

    play() {
      if (!shouldLoop && config.crawl && startPingPongCrawl) {
        // Non-looping: start ping-pong crawl
        const currentPos = position.get()
        // Determine direction based on current position
        const goForward = currentPos < maxScrollPosition / 2
        startPingPongCrawl(goForward)
      } else if (animation) {
        animation.play()
      }
    },

    pause() {
      if (animation) {
        animation.pause()
      }
    },

    current() {
      return curIndex
    },

    closestIndex(setCurrent) {
      return closestIndex(setCurrent)
    },

    stopAutoplay() {
      if (autoplayTimer) {
        clearInterval(autoplayTimer)
        autoplayTimer = null
      }
    },

    startAutoplay(seconds) {
      this.stopAutoplay()
      const interval = Math.abs(seconds) * 1000
      const direction = seconds > 0 ? 'next' : 'previous'
      autoplayTimer = setInterval(() => {
        if (direction === 'next') {
          this.next(null, { autoplay: true })
        } else {
          this.previous(null, { autoplay: true })
        }
      }, interval)
    },

    next(vars, options = {}) {
      // Stop autoplay on user interaction (unless this IS autoplay)
      if (!options.autoplay) {
        this.stopAutoplay()
      }
      // Sync curIndex with current scroll position before navigating
      closestIndex(true)
      let nextIndex = curIndex + 1

      // Non-looping: clamp at boundaries
      if (!shouldLoop) {
        const currentPos = position.get()
        const atEnd = currentPos >= maxScrollPosition - 1

        if (nextIndex >= originalItemCount || atEnd) {
          // Autoplay resets to start, user navigation clamps
          if (options.autoplay) {
            nextIndex = 0
          } else {
            return // Clamp - do nothing at boundary
          }
        }
      }

      return toIndex(nextIndex, vars)
    },

    previous(vars, options = {}) {
      // Stop autoplay on user interaction (unless this IS autoplay)
      if (!options.autoplay) {
        this.stopAutoplay()
      }
      // Sync curIndex with current scroll position before navigating
      closestIndex(true)
      let prevIndex = curIndex - 1

      // Non-looping: clamp at boundaries
      if (!shouldLoop && prevIndex < 0) {
        // Autoplay resets to end, user navigation clamps
        if (options.autoplay) {
          prevIndex = originalItemCount - 1
        } else {
          return // Clamp - do nothing at boundary
        }
      }

      return toIndex(prevIndex, vars)
    },

    toIndex(index, vars) {
      return toIndex(index, vars)
    },

    refresh(deep) {
      return refresh(deep)
    },

    destroy() {
      // Stop autoplay
      this.stopAutoplay()

      // Stop all animations (C9)
      if (animation) {
        animation.stop()
        animation = null
      }
      if (speedRampAnimation) {
        speedRampAnimation.stop()
        speedRampAnimation = null
      }
      if (inertiaAnimation) {
        inertiaAnimation.stop()
        inertiaAnimation = null
      }
      if (snapAnimation) {
        snapAnimation.stop()
        snapAnimation = null
      }
      if (navAnimation) {
        navAnimation.stop()
        navAnimation = null
      }

      // Clear pending timeouts (C4)
      if (pingPongTimeout) {
        clearTimeout(pingPongTimeout)
        pingPongTimeout = null
      }

      // Cleanup hover effects (C1/C9)
      if (hoverCleanup) {
        hoverCleanup()
        hoverCleanup = null
      }

      cancelFrame(renderPosition)

      // Cleanup position listeners (C3)
      if (positionUnsubscribe) {
        positionUnsubscribe()
        positionUnsubscribe = null
      }
      if (indexUnsubscribe) {
        indexUnsubscribe()
        indexUnsubscribe = null
      }

      // Cleanup drag
      if (dragState && dragState.cleanup) {
        dragState.cleanup()
      }

      // Cleanup resize listener
      window.removeEventListener('APPLICATION:RESIZE', handleResize)

      // Remove clone elements from DOM (C10)
      const clones = trackElement.querySelectorAll('[data-looper-clone]')
      clones.forEach(clone => clone.remove())

      // Clear inline styles on track element (C10)
      trackElement.style.willChange = ''
      trackElement.style.transform = ''

      // Clear inline styles on the drag surface
      dragSurface.style.touchAction = ''
      dragSurface.style.cursor = ''

      // Detach render effects
      activeEffects.forEach(instance => {
        if (typeof instance.destroy === 'function') instance.destroy()
      })
      activeEffects = []
      effectCache = []

      // Clear item wrap transforms (and effect styles)
      items.forEach(item => {
        item.style.transform = ''
        item.style.transformOrigin = ''
        item.style.opacity = ''
        item.style.zIndex = ''
        item.style.visibility = ''
        item.style.filter = ''
      })

      // Destroy position value
      position.destroy()
    },
  }

  // Initialize
  init()

  return loopController
}

/**
 * Looper Module Class
 */
export default class Looper {
  constructor(app, opts = {}) {
    this.app = app
    this.opts = applyNestedDefaults(opts, DEFAULT_OPTIONS)
    this.loopers = []
    this.pendingLoopers = []
    this.init()
  }

  init() {
    this.looperElements = all(this.opts.selector)
    this.looperElements.forEach((element, idx) => {
      const items = all(element, ITEM_SELECTOR)

      if (!items.length) {
        return
      }

      // Find the wrapper element (with opacity: 0)
      const wrapper =
        find(element, '[data-looper-container]') || find(element, '.looper-wrapper')

      if (!wrapper) {
        console.error(
          '[Looper] No wrapper element found (expected [data-looper-container] or .looper-wrapper)'
        )
      }

      const speed = ['mobile', 'iphone'].includes(this.app.breakpoint)
        ? this.opts.speed.sm
        : this.opts.speed.lg

      // Parse data attributes with support for explicit "false" values
      const looperEl = element.querySelector('[data-looper]')

      // Snap: data-looper-snap or data-looper-snap="false"
      const hasSnapAttr = looperEl?.hasAttribute('data-looper-snap')
      const snapValue = looperEl?.getAttribute('data-looper-snap')
      const shouldSnap = snapValue === 'false' ? false : this.opts.snap || hasSnapAttr

      // Crawl: data-looper-crawl or data-looper-crawl="false"
      const hasCrawlAttr = looperEl?.hasAttribute('data-looper-crawl')
      const crawlValue = looperEl?.getAttribute('data-looper-crawl')
      const shouldCrawl = crawlValue === 'false' ? false : hasCrawlAttr || this.opts.crawl

      // Reverse: data-looper-reverse or data-looper-reverse="false"
      const hasReverseAttr = looperEl?.hasAttribute('data-looper-reverse')
      const reverseValue = looperEl?.getAttribute('data-looper-reverse')
      const isReverse = reverseValue === 'false' ? false : hasReverseAttr

      // Autoplay: data-looper-autoplay="5" (seconds, negative for previous)
      const autoplayValue = looperEl?.getAttribute('data-looper-autoplay')
      const autoplayInterval = autoplayValue ? parseFloat(autoplayValue) : null

      // Loop: data-looper-loop or data-looper-loop="false"
      const hasLoopAttr = looperEl?.hasAttribute('data-looper-loop')
      const loopValue = looperEl?.getAttribute('data-looper-loop')
      const shouldLoop = loopValue === 'false' ? false : this.opts.loop

      // End alignment: data-looper-end-alignment="right" or "start"
      const endAlignmentValue = looperEl?.getAttribute('data-looper-end-alignment')
      const endAlignment = endAlignmentValue || this.opts.endAlignment

      // Center: data-looper-center or data-looper-center="false"
      const hasCenterAttr = looperEl?.hasAttribute('data-looper-center')
      const centerValue = looperEl?.getAttribute('data-looper-center')
      const shouldCenterSlide = centerValue === 'false' ? false : hasCenterAttr

      // Peek: data-looper-peek or data-looper-peek="false"
      // Centers viewport on the gap between two items (half | full | full | half)
      const hasPeekAttr = looperEl?.hasAttribute('data-looper-peek')
      const peekValue = looperEl?.getAttribute('data-looper-peek')
      const shouldPeek = peekValue === 'false' ? false : hasPeekAttr || this.opts.peek

      // Create stub for Moonwalk compatibility
      const stubLoop = {
        play: () => {},
        pause: () => {},
        isReversed: isReverse,
      }

      element.$loop = stubLoop

      // Store for later initialization
      this.pendingLoopers.push({
        element,
        wrapper,
        items,
        config: {
          paused: true,
          repeat: -1,
          draggable: this.opts.draggable,
          center: this.opts.center,
          centerSlide: shouldCenterSlide || shouldPeek,
          peek: shouldPeek,
          snap: shouldSnap,
          speed,
          reversed: isReverse,
          loop: shouldLoop,
          crawl: shouldCrawl,
          autoplayInterval,
          endAlignment,
          looperEl,
          effects: this.opts.effects || [],
          ease: this.opts.ease,
          throwResistance: this.opts.throwResistance,
          throwPower: this.opts.throwPower,
          throwVelocityMultiplier: this.opts.throwVelocityMultiplier,
          snapVelocityMultiplier: this.opts.snapVelocityMultiplier,
          snapDuration: this.opts.snapDuration,
          snapBounce: this.opts.snapBounce,
          edgeStiffness: this.opts.edgeStiffness,
          edgeDamping: this.opts.edgeDamping,
          edgeElasticity: this.opts.edgeElasticity,
          minimumMovement: this.opts.minimumMovement,
          touchMinimumMovement: this.opts.touchMinimumMovement,
        },
      })
    })

    // Register callback for when layout is ready
    if (this.app.state?.revealed) this.finalizeLoopers()
    else this.unsubscribe = this.app.registerCallback('APPLICATION:REVEALED', () => this.finalizeLoopers())
  }

  finalizeLoopers() {
    this.pendingLoopers.forEach(({ element, wrapper, items, config }, idx) => {
      // Pass wrapper to config for display element lookup
      config.wrapper = wrapper

      // Create the real loop
      const loop = horizontalLoop(this.app, items, config)

      // Start playing if crawl enabled
      if (config.crawl) {
        loop.play()
      }

      // Start autoplay if configured
      if (config.autoplayInterval && !isNaN(config.autoplayInterval)) {
        loop.startAutoplay(config.autoplayInterval)
      }

      // Replace stub with real loop
      element.$loop = loop

      // Setup navigation buttons if present (C2 - store refs for cleanup)
      const next = find(element, '[data-panner-next]')
      const previous = find(element, '[data-panner-previous]')
      const navCleanups = []

      if (next) {
        const onNext = () => loop.next({ duration: 0.85, ease: 'easeInOut' })
        next.addEventListener('click', onNext)
        navCleanups.push(() => next.removeEventListener('click', onNext))
      }

      if (previous) {
        const onPrev = () => loop.previous({ duration: 0.85, ease: 'easeInOut' })
        previous.addEventListener('click', onPrev)
        navCleanups.push(() => previous.removeEventListener('click', onPrev))
      }

      // Store nav cleanup on the loop controller
      loop._navCleanups = navCleanups

      // Reveal lazyload images: immediately reveal off-screen items (no visible transition),
      // defer reveal of viewport items until after wrapper fade-in for a nice per-image fade
      if (this.opts.onReveal) {
        // Custom reveal callback — caller handles animation and lazyload
        if (this.app?.lazyload && wrapper) {
          const pictures = all(wrapper, '[data-ll-srcset]')
          pictures.forEach(picture => this.app.lazyload.revealPicture(picture))
        }
        this.opts.onReveal(wrapper, loop)
      } else if (this.app?.lazyload && wrapper) {
        const wrapperRect = wrapper.getBoundingClientRect()
        const pictures = all(wrapper, '[data-ll-srcset]')
        const viewportPictures = []

        pictures.forEach(picture => {
          const rect = picture.getBoundingClientRect()
          const inViewport = rect.right > wrapperRect.left && rect.left < wrapperRect.right
          if (inViewport) {
            viewportPictures.push(picture)
          } else {
            this.app.lazyload.revealPicture(picture)
          }
        })

        // Fade in the WRAPPER (not the outer element!)
        animate(wrapper, { opacity: 1 }, { duration: 0.5, delay: 0.5, ease: 'easeOut' })
          .then(() => {
            viewportPictures.forEach(picture => this.app.lazyload.revealPicture(picture))
          })
      } else if (wrapper) {
        animate(wrapper, { opacity: 1 }, { duration: 0.5, delay: 0.5, ease: 'easeOut' })
      }

      this.loopers.push(loop)
    })

    // Clear pending
    this.pendingLoopers = []
  }

  destroy() {
    this.unsubscribe?.()
    this.loopers.forEach(loop => {
      // Clean up navigation button listeners (C2)
      if (loop._navCleanups) {
        loop._navCleanups.forEach(fn => fn())
        loop._navCleanups = null
      }
      loop.destroy()
    })
    this.loopers = []
    this.pendingLoopers = []
  }
}
