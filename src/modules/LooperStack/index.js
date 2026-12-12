/**
 * LooperStack — a render effect for Looper.
 *
 * Items that reach an edge recede in behind their neighbour instead of sliding
 * out of view. Each item gets a `depth`: how many slots (item width + gap) it
 * has travelled past the edge. The options map depth to pin / scale / offset /
 * rotate / fade / dim.
 *
 * Usage:
 *
 *   import { Looper, LooperStack } from '@brandocms/jupiter'
 *
 *   new Looper(app, { effects: [new LooperStack()] })
 *
 *   <div data-looper data-looper-stack="deck">…</div>
 *
 * The effect applies to loopers with `data-looper-stack` (the value picks a
 * preset), or to every looper with `all: true` (opt out per looper with
 * `data-looper-stack="false"`).
 */

/**
 * @typedef {Object} LooperStackSettings
 * @property {number} pin - 0..1, how firmly an item is held at the edge (1 = stops dead, 0 = keeps sliding)
 * @property {number} scale - Scale lost per slot of depth (0.15 → 0.85 at depth 1)
 * @property {number} offset - Pixels pushed outwards per slot of depth (lets stacked layers peek out)
 * @property {number} rotate - Degrees of rotateY per slot of depth, hinged on the edge (max 90)
 * @property {number} perspective - Perspective in pixels, used with rotate
 * @property {number} fadeFrom - Depth where the fade-out starts
 * @property {number} fadeTo - Depth where the item is fully faded (equal to fadeFrom = no fade)
 * @property {number} dim - Brightness lost over the first slot (0..1)
 * @property {number} maxDepth - Hide the item beyond this depth
 * @property {'linear'|'out'|'inOut'} ease - Curve over the first slot of depth
 * @property {'start'|'end'|'both'} edges - Which edges stack
 * @property {'edge'|'center'} origin - Transform origin: the stacking edge or the item centre
 * @property {number} inset - Move the stacking line inwards in pixels (negative: outwards)
 */

/**
 * @typedef {Object} LooperStackOptions
 * @property {'tuck'|'recede'|'drift'|'deck'|'hinge'|'sink'} preset - Preset used when the attribute has no value
 * @property {boolean} all - Apply to every looper, not only those with data-looper-stack
 * @property {string} attribute - Attribute that opts a looper in and names its preset
 */

/** @type {LooperStackSettings} */
const DEFAULTS = {
  pin: 1,
  scale: 0.15,
  offset: 0,
  rotate: 0,
  perspective: 1000,
  fadeFrom: 0,
  fadeTo: 0,
  dim: 0,
  maxDepth: 1,
  ease: 'out',
  edges: 'both',
  origin: 'edge',
  inset: 0,
}

/** @type {Object<string, Partial<LooperStackSettings>>} */
export const PRESETS = {
  // Stops at the edge, shrinks a little and slides in behind. No fade.
  tuck: { scale: 0.12 },
  // Stops, shrinks back and fades out as it is covered.
  recede: { scale: 0.2, fadeFrom: 0, fadeTo: 1 },
  // Keeps drifting slowly outwards while it shrinks and fades.
  drift: { pin: 0.7, scale: 0.15, fadeFrom: 0.2, fadeTo: 1, ease: 'linear' },
  // Piles up into a visible stack, each layer smaller, darker and peeking out.
  deck: { scale: 0.07, offset: 16, dim: 0.25, fadeFrom: 2, fadeTo: 3, maxDepth: 3, ease: 'linear' },
  // A literal fold: hinges on the edge and turns away into the page.
  hinge: { scale: 0, rotate: 80, perspective: 900, dim: 0.5, fadeFrom: 0.6, fadeTo: 1 },
  // Shrinks and darkens into the background instead of fading.
  sink: { scale: 0.12, dim: 0.75 },
}

const EASINGS = {
  linear: t => t,
  out: t => 1 - Math.pow(1 - t, 3),
  inOut: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
}

const DEFAULT_PRESET = 'tuck'

function resolveSettings(preset, overrides) {
  if (preset && !PRESETS[preset]) {
    console.error(
      `[LooperStack] Unknown preset "${preset}" — expected one of ${Object.keys(PRESETS).join(', ')}`
    )
  }
  const settings = { ...DEFAULTS, ...(PRESETS[preset] || {}), ...overrides }
  if (!EASINGS[settings.ease]) settings.ease = 'linear'
  return settings
}

export default class LooperStack {
  /**
   * @param {Partial<LooperStackOptions & LooperStackSettings>} opts
   */
  constructor(opts = {}) {
    const { preset = DEFAULT_PRESET, all = false, attribute = 'data-looper-stack', ...overrides } =
      opts
    this.preset = preset
    this.all = all
    this.attribute = attribute
    this.overrides = overrides
  }

  /**
   * Called by Looper for each looper. Returns a per-looper instance, or null
   * when this looper doesn't stack.
   * @param {Object} ctx - { el, track, wrapper, items, config, invalidate }
   */
  attach(ctx) {
    const el = ctx.el
    const hasAttr = el?.hasAttribute(this.attribute)
    const value = el?.getAttribute(this.attribute)

    if (value === 'false') return null
    if (!hasAttr && !this.all) return null

    let settings = resolveSettings(value || this.preset, this.overrides)

    return {
      name: 'stack',
      renderOnChange: true,

      get settings() {
        return { ...settings }
      },

      /**
       * Retune live. Takes a preset name, or settings (optionally with a `preset` key).
       * @param {string|Partial<LooperStackSettings & { preset: string }>} next
       */
      set(next) {
        if (typeof next === 'string') {
          settings = resolveSettings(next, {})
        } else {
          const { preset, ...rest } = next || {}
          settings = preset ? resolveSettings(preset, rest) : { ...settings, ...rest }
          if (!EASINGS[settings.ease]) settings.ease = 'linear'
        }
        ctx.invalidate()
      },

      render(item, style, view) {
        renderItem(settings, item, style, view)
      },
    }
  }
}

/**
 * @param {LooperStackSettings} f
 */
function renderItem(f, item, style, view) {
  const w = item.width
  const x = item.x
  const slot = w + view.gap
  const startEdge = f.inset
  const endEdge = view.containerWidth - f.inset

  let side = 0
  let d = 0
  if (f.edges !== 'end' && x < startEdge) {
    side = -1
    d = startEdge - x
  } else if (f.edges !== 'start' && x + w > endEdge) {
    side = 1
    d = x + w - endEdge
  }

  if (side === 0) return

  const depth = slot > 0 ? d / slot : 0

  if (depth >= f.maxDepth) {
    style.visibility = 'hidden'
    return
  }

  // Eased through the first slot, linear beyond it (deeper deck layers)
  const t = depth < 1 ? EASINGS[f.ease](depth) : depth

  // pin holds the item at the edge; offset pushes each layer outwards
  const shift = -side * d * f.pin + side * t * f.offset
  const scale = Math.max(0, 1 - t * f.scale)
  const rotate = -side * Math.min(90, t * f.rotate)

  let transform = shift !== 0 ? `translateX(${shift.toFixed(2)}px)` : ''
  if (rotate !== 0) {
    transform += ` perspective(${f.perspective}px) rotateY(${rotate.toFixed(2)}deg)`
  }
  if (scale !== 1) transform += ` scale(${scale.toFixed(4)})`

  style.transform = style.transform ? `${style.transform} ${transform.trim()}` : transform.trim()
  style.origin =
    f.origin === 'center' ? 'center center' : side === -1 ? 'left center' : 'right center'

  // Behind everything at depth 0, deeper layers further back. Negative values
  // stay inside the track's stacking context (it has will-change: transform)
  style.zIndex = -1 - Math.floor(depth * 10)

  if (f.fadeTo > f.fadeFrom) {
    style.opacity *= 1 - Math.min(1, Math.max(0, (depth - f.fadeFrom) / (f.fadeTo - f.fadeFrom)))
  }

  const brightness = Math.max(0, 1 - Math.min(1, t) * f.dim)
  if (brightness < 1) {
    const dim = `brightness(${brightness.toFixed(3)})`
    style.filter = style.filter ? `${style.filter} ${dim}` : dim
  }
}
