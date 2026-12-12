// @ts-check
const { test, expect } = require('@playwright/test')

/**
 * Helper: Navigate to a looper test page and wait for initialization
 */
async function gotoLooper(page, pageName, testId) {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(`/looper/${pageName}.html`)

  // Wait for the looper wrapper to fade in (opacity: 1)
  const wrapper = page.locator(`[data-testid="${testId}"] [data-looper-container]`)
  await expect(wrapper).toHaveCSS('opacity', '1', { timeout: 5000 })
}

/**
 * Helper: Get looper state via evaluate
 */
async function getLooperState(page, testId) {
  return page.locator(`[data-testid="${testId}"]`).evaluate(el => {
    const controller = el.$loop
    const track = el.querySelector('[data-looper]')
    const items = track.querySelectorAll('[data-looper-item]')

    return {
      position: controller?.position?.get() ?? null,
      currentIndex: controller?.current?.() ?? null,
      isLooping: controller?.isLooping ?? null,
      totalItems: items.length,
      originalCount: Array.from(items).filter(i => !i.hasAttribute('data-looper-clone')).length,
      cloneCount: Array.from(items).filter(i => i.hasAttribute('data-looper-clone')).length
    }
  })
}

/**
 * Helper: Get gaps between adjacent items (filters out wrap gaps)
 */
async function getGapsBetweenItems(page, testId) {
  return page.locator(`[data-testid="${testId}"] [data-looper-item]`).evaluateAll(items => {
    const gaps = []
    for (let i = 0; i < items.length - 1; i++) {
      const currRight = items[i].getBoundingClientRect().right
      const nextLeft = items[i + 1].getBoundingClientRect().left
      const gap = nextLeft - currRight
      // Only count reasonable gaps (not wrap gaps which are large negative)
      if (gap > -100 && gap < 200) {
        gaps.push(Math.round(gap))
      }
    }
    return gaps
  })
}

/**
 * Helper: Perform drag gesture on looper
 */
async function dragLooper(page, testId, deltaX) {
  const looper = page.locator(`[data-testid="${testId}"]`)
  const box = await looper.boundingBox()
  const startX = box.x + box.width / 2
  const startY = box.y + box.height / 2

  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + deltaX, startY, { steps: 10 })
  await page.mouse.up()
}

/**
 * Helper: Pause looper animation
 */
async function pauseLooper(page, testId) {
  await page.locator(`[data-testid="${testId}"]`).evaluate(el => {
    el.$loop?.pause()
  })
}

test.describe('Jupiter Looper Module', () => {
  test.describe('Initialization', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'basic', 'looper-basic')
    })

    test('wrapper fades in after initialization', async ({ page }) => {
      const wrapper = page.locator('[data-testid="looper-basic"] [data-looper-container]')
      await expect(wrapper).toBeVisible()
      const opacity = await wrapper.evaluate(el => getComputedStyle(el).opacity)
      expect(parseFloat(opacity)).toBe(1)
    })

    test('clones are created for loop mode', async ({ page }) => {
      const state = await getLooperState(page, 'looper-basic')
      expect(state.originalCount).toBe(5)
      expect(state.cloneCount).toBeGreaterThan(0)
      expect(state.totalItems).toBeGreaterThan(state.originalCount)
    })

    test('clones have data-looper-clone attribute', async ({ page }) => {
      const clones = page.locator('[data-testid="looper-basic"] [data-looper-clone]')
      expect(await clones.count()).toBeGreaterThan(0)
    })

    test('original items do not have clone attribute', async ({ page }) => {
      const originals = page.locator('[data-testid="looper-basic"] [data-looper-item]:not([data-looper-clone])')
      expect(await originals.count()).toBe(5)
    })

    test('track element has transform applied', async ({ page }) => {
      const track = page.locator('[data-testid="looper-basic"] [data-looper]')
      const transform = await track.evaluate(el => getComputedStyle(el).transform)
      expect(transform).not.toBe('none')
    })
  })

  test.describe('Loop Mode - Items In Front of Start', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'basic', 'looper-basic')
    })

    test('loop mode creates clones and has items before viewport start', async ({ page }) => {
      const state = await getLooperState(page, 'looper-basic')
      expect(state.cloneCount).toBeGreaterThan(0)

      await pauseLooper(page, 'looper-basic')
      await page.waitForTimeout(100)

      const hasItemsInFront = await page.locator('[data-testid="looper-basic"] [data-looper-item]').evaluateAll(items => {
        return items.some(item => item.getBoundingClientRect().left < 0)
      })
      expect(hasItemsInFront).toBe(true)
    })

    test('can drag in both directions', async ({ page }) => {
      await pauseLooper(page, 'looper-basic')
      const initialState = await getLooperState(page, 'looper-basic')
      const initialPos = initialState.position

      await dragLooper(page, 'looper-basic', -200)
      await page.waitForTimeout(500)
      let state = await getLooperState(page, 'looper-basic')
      expect(state.position).toBeGreaterThan(initialPos)

      await dragLooper(page, 'looper-basic', 400)
      await page.waitForTimeout(500)
      state = await getLooperState(page, 'looper-basic')
      expect(state.position).toBeLessThan(initialPos + 200)
    })

    test('position is unbounded in loop mode', async ({ page }) => {
      await pauseLooper(page, 'looper-basic')
      await page.waitForTimeout(100)

      for (let i = 0; i < 5; i++) {
        await dragLooper(page, 'looper-basic', -500)
        await page.waitForTimeout(200)
      }

      const state = await getLooperState(page, 'looper-basic')
      expect(state.position).toBeGreaterThan(3000)
    })
  })

  test.describe('Spacing and Gaps', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'basic', 'looper-basic')
    })

    test('gaps between items are consistent (20px)', async ({ page }) => {
      await pauseLooper(page, 'looper-basic')
      await page.waitForTimeout(100)

      const gaps = await getGapsBetweenItems(page, 'looper-basic')
      expect(gaps.length).toBeGreaterThan(0)
      const uniqueGaps = [...new Set(gaps)]
      expect(uniqueGaps).toHaveLength(1)
      expect(uniqueGaps[0]).toBe(20)
    })

    test('gaps consistent between original and cloned items', async ({ page }) => {
      await pauseLooper(page, 'looper-basic')
      await page.waitForTimeout(100)

      const gaps = await page.locator('[data-testid="looper-basic"] [data-looper-item]').evaluateAll(items => {
        const results = []
        for (let i = 0; i < items.length - 1; i++) {
          const currRight = items[i].getBoundingClientRect().right
          const nextLeft = items[i + 1].getBoundingClientRect().left
          const gap = nextLeft - currRight
          if (gap > -100 && gap < 200) {
            results.push({ gap: Math.round(gap) })
          }
        }
        return results
      })

      const gapValues = gaps.map(g => g.gap)
      const uniqueGaps = [...new Set(gapValues)]
      expect(uniqueGaps).toHaveLength(1)
      expect(uniqueGaps[0]).toBe(20)
    })
  })

  test.describe('Center Mode', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'center', 'looper-center')
    })

    test('center mode centers active item in viewport', async ({ page }) => {
      const result = await page.locator('[data-testid="looper-center"]').evaluate(el => {
        const containerRect = el.getBoundingClientRect()
        const viewportCenter = containerRect.left + containerRect.width / 2
        const items = el.querySelectorAll('[data-looper-item]:not([data-looper-clone])')
        let closestDistance = Infinity
        let closestItem = null

        items.forEach((item, i) => {
          const rect = item.getBoundingClientRect()
          const itemCenter = rect.left + rect.width / 2
          const distance = Math.abs(itemCenter - viewportCenter)
          if (distance < closestDistance) {
            closestDistance = distance
            closestItem = { index: i, distance }
          }
        })

        return { closestItem }
      })

      expect(result.closestItem.distance).toBeLessThan(10)
    })

    test('center mode starts at middle item (index 2 for 5 items)', async ({ page }) => {
      const state = await getLooperState(page, 'looper-center')
      expect(state.currentIndex).toBe(2)
    })

    test('non-loop center mode clamps at edges', async ({ page }) => {
      await pauseLooper(page, 'looper-center-nonloop')

      const prevButton = page.locator('[data-testid="looper-center-nonloop"] [data-panner-previous]')
      for (let i = 0; i < 5; i++) {
        await prevButton.click()
        await page.waitForTimeout(800)
      }

      // Try to go previous again - should stay at first item
      await prevButton.click()
      await page.waitForTimeout(800)
      const stateAfter = await getLooperState(page, 'looper-center-nonloop')
      expect(stateAfter.currentIndex).toBe(0)
    })
  })

  test.describe('Peek Mode', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'peek', 'looper-peek')
    })

    /**
     * Where the first original item and the gap after it sit relative to
     * the looper's centre line
     */
    async function getPeekLayout(page, testId) {
      return page.locator(`[data-testid="${testId}"]`).evaluate(el => {
        const containerRect = el.getBoundingClientRect()
        const viewportCenter = containerRect.left + containerRect.width / 2
        const items = el.querySelectorAll('[data-looper-item]:not([data-looper-clone])')
        const first = items[0].getBoundingClientRect()
        const second = items[1].getBoundingClientRect()
        // Visible items in on-screen order (looped items wrap out of DOM order)
        const visible = Array.from(el.querySelectorAll('[data-looper-item]'))
          .map(item => ({ item, rect: item.getBoundingClientRect() }))
          .filter(({ rect }) => rect.right > containerRect.left && rect.left < containerRect.right)
          .sort((a, b) => a.rect.left - b.rect.left)
          .map(({ item }) => item.textContent.trim())

        return {
          firstLeft: first.left - containerRect.left,
          firstRight: first.right - viewportCenter,
          gapCenterOffset: (first.right + second.left) / 2 - viewportCenter,
          visible,
        }
      })
    }

    test('loop: starts at the first item with the gap after it centred', async ({ page }) => {
      const state = await getLooperState(page, 'looper-peek')
      expect(state.currentIndex).toBe(0)

      const layout = await getPeekLayout(page, 'looper-peek')
      expect(Math.abs(layout.gapCenterOffset)).toBeLessThan(2)
      // First item fully visible, left of centre
      expect(layout.firstLeft).toBeGreaterThanOrEqual(0)
      expect(layout.firstRight).toBeLessThanOrEqual(0)
      // Last item peeks in from the left
      expect(layout.visible[0]).toBe('5')
    })

    test('non-loop: starts at the first item, clamped to the start', async ({ page }) => {
      const state = await getLooperState(page, 'looper-peek-nonloop')
      expect(state.currentIndex).toBe(0)
      expect(state.position).toBe(0)
      const layout = await getPeekLayout(page, 'looper-peek-nonloop')
      expect(layout.visible[0]).toBe('1')
    })
  })

  test.describe('Drag Interaction', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'drag', 'looper-basic')
    })

    test('dragging moves the track', async ({ page }) => {
      await pauseLooper(page, 'looper-basic')
      await page.waitForTimeout(100)

      const initialState = await getLooperState(page, 'looper-basic')
      const initialPos = initialState.position

      await dragLooper(page, 'looper-basic', -300)
      await page.waitForTimeout(100)

      const finalState = await getLooperState(page, 'looper-basic')
      expect(finalState.position).toBeGreaterThan(initialPos)
    })

    test('throwing past either edge of the viewport releases the carousel on return', async ({ page }) => {
      const wrapper = page.getByTestId('looper-basic').locator('[data-looper-container]')
      const track = wrapper.locator('[data-looper]')
      const { width } = page.viewportSize()
      const { y, height } = await wrapper.boundingBox()
      const midY = y + height / 2
      for (const edge of [-80, width + 80]) {
        await page.mouse.move(width / 2, midY)
        await page.mouse.down()
        await page.mouse.move((width / 2 + edge) / 2, midY, { steps: 4 })
        await expect(track).toHaveClass(/looper-dragging/)
        await page.mouse.move(edge, midY, { steps: 4 })
        await page.mouse.up()
        await page.mouse.move(width / 2, midY)
        await expect(track).not.toHaveClass(/looper-dragging/)
        await expect(wrapper).toHaveCSS('cursor', 'grab')
      }
    })

    test('a missed mouse release ends the drag before the returning pointer moves the row', async ({ page }) => {
      const row = page.getByTestId('looper-links')
      const start = await row.evaluate(el => el.$loop.position.get())
      const result = await row.evaluate(row => {
        const surface = row.querySelector('[data-looper-container]')
        const track = row.querySelector('[data-looper]')
        const send = (type, x, buttons) => surface.dispatchEvent(new PointerEvent(type, {
          pointerId: 41, pointerType: 'mouse', isPrimary: true, clientX: x, buttons, bubbles: true,
        }))
        const position = () => row.$loop.position.get()
        const start = position()
        send('pointerdown', 400, 1)
        send('pointermove', 220, 1)
        const dragged = position() - start
        // No pointerup or lostpointercapture reached this window.
        send('pointermove', 910, 0)
        send('pointermove', 620, 0)
        const returned = position() - start
        const dragging = track.classList.contains('looper-dragging')
        const cursor = surface.style.cursor
        // There is no post-drag click to suppress after a missed release.
        const link = track.querySelector('a')
        let clicked = false
        link.addEventListener('click', e => { e.preventDefault(); clicked = true })
        link.click()
        return { dragged, returned, dragging, cursor, clicked }
      })
      expect(result).toEqual({ dragged: 180, returned: 180, dragging: false, cursor: 'grab', clicked: true })
      // The snap row should still settle onto the next 300px card after the 20px gap.
      await expect.poll(() => row.evaluate(el => el.$loop.position.get())).toBeCloseTo(start + 320, 0)
    })

    test('another pointer cannot take over a drag and window blur releases it', async ({ page }) => {
      const result = await page.getByTestId('looper-basic').evaluate(row => {
        const surface = row.querySelector('[data-looper-container]')
        const track = row.querySelector('[data-looper]')
        const send = (type, x, pointerId) => surface.dispatchEvent(new PointerEvent(type, {
          pointerId, pointerType: 'touch', clientX: x, buttons: type === 'pointerup' ? 0 : 1, bubbles: true,
        }))
        const position = () => row.$loop.position.get()
        const start = position()
        send('pointerdown', 600, 1)
        send('pointermove', 500, 1)
        send('pointerdown', 200, 2)
        send('pointermove', 100, 2)
        send('pointerup', 100, 2)
        const stillDragging = track.classList.contains('looper-dragging')
        send('pointermove', 360, 1)
        window.dispatchEvent(new Event('blur'))
        send('pointermove', 120, 1)
        return { stillDragging, dragging: track.classList.contains('looper-dragging'), delta: position() - start }
      })
      expect(result.stillDragging).toBe(true)
      expect(result.dragging).toBe(false)
      expect(result.delta).toBeCloseTo(240)
    })

    test('mouse capture follows a horizontal drag and cleans up if the browser drops it', async ({ page }) => {
      const wrapper = page.getByTestId('looper-basic').locator('[data-looper-container]')
      const track = wrapper.locator('[data-looper]')
      const box = await wrapper.boundingBox()
      await wrapper.evaluate(el => el.addEventListener('pointerdown', event => {
        el.dataset.pointer = String(event.pointerId)
      }, { once: true }))
      await page.mouse.move(box.x + 400, box.y + 80)
      await page.mouse.down()
      await page.mouse.move(box.x + 200, box.y + 80, { steps: 3 })
      await expect(track).toHaveClass(/looper-dragging/)
      const captured = await wrapper.evaluate(el => {
        const id = Number(el.dataset.pointer)
        if (!el.hasPointerCapture(id)) return false
        el.releasePointerCapture(id)
        return true
      })
      expect(captured).toBe(true)
      await page.mouse.move(box.x + 180, box.y + 80)
      await expect(track).not.toHaveClass(/looper-dragging/)
      await expect(wrapper).toHaveCSS('cursor', 'grab')
      await page.mouse.up()
      await page.mouse.down()
      await page.mouse.move(box.x + 80, box.y + 80)
      await expect(track).toHaveClass(/looper-dragging/)
      await page.mouse.up()
      await expect(track).not.toHaveClass(/looper-dragging/)
    })

    test('click still works on link items', async ({ page }) => {
      await page.evaluate(() => { window.location.hash = '' })

      await page.locator('[data-testid="looper-links"]').evaluate(el => {
        const link = el.querySelector('a[href="#link1"]')
        if (link) link.click()
      })
      await page.waitForTimeout(300)

      const newHash = await page.evaluate(() => window.location.hash)
      expect(newHash).toBe('#link1')
    })

    test('drag vs click threshold - large drag does not trigger click', async ({ page }) => {
      await page.evaluate(() => { window.location.hash = '' })

      const linkItem = page.locator('[data-testid="looper-links"] a[href="#link1"]').first()
      const box = await linkItem.boundingBox()

      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2 - 100, box.y + box.height / 2, { steps: 10 })
      await page.mouse.up()
      await page.waitForTimeout(500)

      const hash = await page.evaluate(() => window.location.hash)
      expect(hash).toBe('')
    })
  })

  test.describe('Snap Behavior', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'snap', 'looper-snap')
    })

    test('snaps to nearest item after drag', async ({ page }) => {
      await pauseLooper(page, 'looper-snap')
      await dragLooper(page, 'looper-snap', -100)
      await page.waitForTimeout(1000)

      const state = await getLooperState(page, 'looper-snap')
      expect(Number.isInteger(state.currentIndex)).toBe(true)
    })

    test('snap animation completes smoothly', async ({ page }) => {
      await pauseLooper(page, 'looper-snap')
      await dragLooper(page, 'looper-snap', -150)
      await page.waitForTimeout(1000)

      const finalState = await getLooperState(page, 'looper-snap')
      expect(finalState.currentIndex).toBeDefined()
    })

    test('snap in non-loop mode clamps to bounds', async ({ page }) => {
      await pauseLooper(page, 'looper-end-right')
      await dragLooper(page, 'looper-end-right', -2000)
      await page.waitForTimeout(1000)

      const state = await getLooperState(page, 'looper-end-right')
      expect(state.currentIndex).toBeLessThanOrEqual(4)
    })
  })

  test.describe('Navigation', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'navigation', 'looper-index')
      // Wait for index display to be populated (confirms looper fully initialized)
      await expect(page.locator('[data-testid="looper-index"] [data-looper-slide-index]'))
        .toHaveText('1', { timeout: 5000 })
    })

    test('next button advances to next item', async ({ page }) => {
      const indexDisplay = page.locator('[data-testid="looper-index"] [data-looper-slide-index]')

      await page.locator('[data-testid="looper-index"] [data-panner-next]').click()
      await expect(indexDisplay).toHaveText('2', { timeout: 3000 })
    })

    test('previous button goes to previous item', async ({ page }) => {
      const indexDisplay = page.locator('[data-testid="looper-index"] [data-looper-slide-index]')

      await page.locator('[data-testid="looper-index"] [data-panner-next]').click()
      await expect(indexDisplay).toHaveText('2', { timeout: 3000 })
      // Wait for snap animation to fully settle before clicking previous
      await page.waitForTimeout(1000)

      await page.locator('[data-testid="looper-index"] [data-panner-previous]').click()
      await expect(indexDisplay).toHaveText('1', { timeout: 3000 })
    })

    test('loop mode wraps from last to first', async ({ page }) => {
      const indexDisplay = page.locator('[data-testid="looper-index"] [data-looper-slide-index]')
      const nextButton = page.locator('[data-testid="looper-index"] [data-panner-next]')

      for (let i = 0; i < 4; i++) {
        await nextButton.click()
        await page.waitForTimeout(800)
      }

      await expect(indexDisplay).toHaveText('5', { timeout: 2000 })

      await nextButton.click()
      await page.waitForTimeout(800)
      await expect(indexDisplay).toHaveText('1', { timeout: 2000 })
    })

    test('non-loop mode navigation clamps at boundaries', async ({ page }) => {
      // Set position to 0 (index 0) directly
      await page.locator('[data-testid="looper-end-right"]').evaluate(el => {
        el.$loop?.position?.set(0)
      })
      await page.waitForTimeout(500)

      const indexBefore = await page.locator('[data-testid="looper-end-right"]').evaluate(el => {
        el.$loop?.closestIndex?.(true)
        return el.$loop?.current?.() ?? -1
      })
      expect(indexBefore).toBe(0)

      // previous() at index 0 should clamp
      await page.locator('[data-testid="looper-end-right"]').evaluate(el => {
        el.$loop?.previous?.()
      })
      await page.waitForTimeout(1000)

      const indexAfterPrevious = await page.locator('[data-testid="looper-end-right"]').evaluate(el => {
        return el.$loop?.current?.() ?? -1
      })
      expect(indexAfterPrevious).toBe(0)

      // Set position to last item
      await page.locator('[data-testid="looper-end-right"]').evaluate(el => {
        const times = el.$loop?.times
        const lastTime = times[times.length - 1]
        el.$loop?.position?.set(lastTime * 100)
      })
      await page.waitForTimeout(500)

      const indexAtEnd = await page.locator('[data-testid="looper-end-right"]').evaluate(el => {
        el.$loop?.closestIndex?.(true)
        return el.$loop?.current?.() ?? -1
      })
      expect(indexAtEnd).toBe(4)

      // next() at last index should clamp
      await page.locator('[data-testid="looper-end-right"]').evaluate(el => {
        el.$loop?.next?.()
      })
      await page.waitForTimeout(1000)

      const indexAfterNext = await page.locator('[data-testid="looper-end-right"]').evaluate(el => {
        return el.$loop?.current?.() ?? -1
      })
      expect(indexAfterNext).toBe(4)
    })

    test('index display shows correct count', async ({ page }) => {
      const countDisplay = page.locator('[data-testid="looper-index"] [data-looper-slide-count]')
      await expect(countDisplay).toHaveText('5')
    })
  })

  test.describe('Autoplay', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'autoplay', 'looper-autoplay')
    })

    test('autoplay advances automatically', async ({ page }) => {
      const initialIndex = await page.locator('[data-testid="looper-autoplay"]').evaluate(el => {
        return el.$loop?.current?.() ?? 0
      })

      await page.waitForTimeout(4000)

      const newIndex = await page.locator('[data-testid="looper-autoplay"]').evaluate(el => {
        return el.$loop?.current?.() ?? 0
      })

      expect(newIndex).toBeGreaterThan(initialIndex)
    })

    test('autoplay stops on user interaction', async ({ page }) => {
      // Interact with the looper (drag)
      await dragLooper(page, 'looper-autoplay', -100)
      await page.waitForTimeout(1000)

      const indexAfterDrag = await page.locator('[data-testid="looper-autoplay"]').evaluate(el => {
        return el.$loop?.current?.() ?? 0
      })

      await page.waitForTimeout(4000)

      const indexAfterWait = await page.locator('[data-testid="looper-autoplay"]').evaluate(el => {
        return el.$loop?.current?.() ?? 0
      })

      expect(indexAfterWait).toBe(indexAfterDrag)
    })
  })

  test.describe('Crawl Animation', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'basic', 'looper-basic')
    })

    test('crawl animates continuously', async ({ page }) => {
      const initialState = await getLooperState(page, 'looper-basic')
      const initialPos = initialState.position

      await page.waitForTimeout(2000)

      const newState = await getLooperState(page, 'looper-basic')
      expect(newState.position).not.toBe(initialPos)
    })

    test('reversed crawl goes right-to-left', async ({ page }) => {
      const initialState = await getLooperState(page, 'looper-reversed')
      const initialPos = initialState.position

      await page.waitForTimeout(2000)

      const newState = await getLooperState(page, 'looper-reversed')
      expect(newState.position).not.toBe(initialPos)
    })

    test('hover slows down crawl speed', async ({ page }) => {
      const initialState = await getLooperState(page, 'looper-basic')

      await page.locator('[data-testid="looper-basic"]').hover()
      await page.waitForTimeout(500)
      const posAfterHover = await getLooperState(page, 'looper-basic')

      await page.mouse.move(0, 0)
      await page.waitForTimeout(500)
      const posAfterUnhover = await getLooperState(page, 'looper-basic')

      const movementDuringHover = Math.abs(posAfterHover.position - initialState.position)
      const movementAfterUnhover = Math.abs(posAfterUnhover.position - posAfterHover.position)

      expect(movementAfterUnhover).toBeGreaterThan(movementDuringHover * 0.5)
    })
  })

  test.describe('Non-Loop Boundaries', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'nonloop', 'looper-end-right')
    })

    test('linear mode stops at start boundary', async ({ page }) => {
      await dragLooper(page, 'looper-end-right', 500)
      await page.waitForTimeout(1500)

      const state = await getLooperState(page, 'looper-end-right')
      expect(state.currentIndex).toBe(0)
    })

    test('linear mode clamps position at end boundary', async ({ page }) => {
      await dragLooper(page, 'looper-end-right', -2000)
      await page.waitForTimeout(1500)

      const state = await getLooperState(page, 'looper-end-right')
      expect(state.currentIndex).toBeGreaterThan(0)
    })

    test('dragging past the end stretches with resistance and settles back', async ({ page }) => {
      const id = 'looper-end-right'
      await dragLooper(page, id, -3000)
      await page.waitForTimeout(1500)
      const end = (await getLooperState(page, id)).position

      const box = await page.locator(`[data-testid="${id}"]`).boundingBox()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - 300, y, { steps: 15 })
      await page.waitForTimeout(300)

      // Holding 300px past the end: the row gives, but less than the pointer moved
      const held = (await getLooperState(page, id)).position
      expect(held - end).toBeGreaterThan(20)
      expect(held - end).toBeLessThan(300)

      await page.mouse.up()
      await page.waitForTimeout(1000)
      const settled = (await getLooperState(page, id)).position
      expect(Math.abs(settled - end)).toBeLessThan(1)
    })

    test('throwing into the end overshoots and settles quickly', async ({ page }) => {
      const id = 'looper-end-right'
      await dragLooper(page, id, -3000)
      await page.waitForTimeout(1500)
      const end = (await getLooperState(page, id)).position
      await dragLooper(page, id, 400)
      await page.waitForTimeout(1500)

      const box = await page.locator(`[data-testid="${id}"]`).boundingBox()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - 300, y, { steps: 3 })
      await page.mouse.up()

      // Sample the position every frame for 1.5s after release
      const samples = await page.locator(`[data-testid="${id}"]`).evaluate(
        el =>
          new Promise(resolve => {
            const out = []
            const t0 = performance.now()
            const tick = () => {
              out.push([performance.now() - t0, el.$loop.position.get()])
              if (performance.now() - t0 < 1500) requestAnimationFrame(tick)
              else resolve(out)
            }
            requestAnimationFrame(tick)
          })
      )

      expect(samples.every(([, p]) => Number.isFinite(p))).toBe(true)
      // Runs past the edge rather than gliding up to it
      expect(Math.max(...samples.map(([, p]) => p))).toBeGreaterThan(end + 5)
      // And is back on the edge well within a second
      const late = samples.filter(([t]) => t > 1000)
      expect(late.every(([, p]) => Math.abs(p - end) < 1)).toBe(true)
    })

    test('end alignment right keeps last item at right edge', async ({ page }) => {
      const nextButton = page.locator('[data-testid="looper-end-right"] [data-panner-next]')
      for (let i = 0; i < 5; i++) {
        await nextButton.click()
        await page.waitForTimeout(300)
      }
      await page.waitForTimeout(500)

      const result = await page.locator('[data-testid="looper-end-right"]').evaluate(el => {
        const container = el.querySelector('[data-looper-container]')
        const containerRect = container.getBoundingClientRect()
        const items = el.querySelectorAll('[data-looper-item]:not([data-looper-clone])')
        const lastItem = items[items.length - 1]
        const lastItemRect = lastItem.getBoundingClientRect()
        return { difference: Math.abs(containerRect.right - lastItemRect.right) }
      })

      expect(result.difference).toBeLessThan(50)
    })

    test('end alignment start allows scrolling further than end-right', async ({ page }) => {
      // Navigate to last item in end-right mode
      const nextButtonRight = page.locator('[data-testid="looper-end-right"] [data-panner-next]')
      for (let i = 0; i < 4; i++) {
        await nextButtonRight.click()
        await page.waitForTimeout(800)
      }

      const endRightMaxPos = await page.locator('[data-testid="looper-end-right"]').evaluate(el => {
        return el.$loop?.position?.get() ?? 0
      })

      // Navigate to last item in end-start mode
      const nextButtonStart = page.locator('[data-testid="looper-end-start"] [data-panner-next]')
      for (let i = 0; i < 4; i++) {
        await nextButtonStart.click()
        await page.waitForTimeout(800)
      }

      const endStartMaxPos = await page.locator('[data-testid="looper-end-start"]').evaluate(el => {
        return el.$loop?.position?.get() ?? 0
      })

      expect(endStartMaxPos).toBeGreaterThan(endRightMaxPos)
    })
  })

  test.describe('Lazyload Clone Force-Load', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'lazyload', 'looper-lazyload')
    })

    test('cloned images are force-loaded immediately', async ({ page }) => {
      const cloneCount = await page.locator('[data-testid="looper-lazyload"] [data-looper-clone]').count()
      expect(cloneCount).toBeGreaterThan(0)

      const clonePictures = page.locator('[data-testid="looper-lazyload"] [data-looper-clone] [data-ll-srcset]')
      const pictureCount = await clonePictures.count()
      expect(pictureCount).toBeGreaterThan(0)

      for (let i = 0; i < pictureCount; i++) {
        await expect(clonePictures.nth(i)).toHaveAttribute('data-ll-srcset-ready', '')
      }
    })

    test('cloned images have srcset swapped from data-srcset', async ({ page }) => {
      const cloneSources = page.locator('[data-testid="looper-lazyload"] [data-looper-clone] [data-ll-srcset] source')
      const sourceCount = await cloneSources.count()
      expect(sourceCount).toBeGreaterThan(0)

      for (let i = 0; i < sourceCount; i++) {
        const srcset = await cloneSources.nth(i).getAttribute('srcset')
        expect(srcset).toBeTruthy()
        expect(srcset).toContain('blue-400x300.svg')
      }
    })

    test('cloned img elements have data-ll-loaded attribute', async ({ page }) => {
      const cloneImgs = page.locator('[data-testid="looper-lazyload"] [data-looper-clone] [data-ll-srcset] img')
      const imgCount = await cloneImgs.count()
      expect(imgCount).toBeGreaterThan(0)

      for (let i = 0; i < imgCount; i++) {
        await expect(cloneImgs.nth(i)).toHaveAttribute('data-ll-loaded', '')
      }
    })
  })

  test.describe('Destroy and Cleanup', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'destroy', 'looper-destroy')
    })

    test('destroy removes clone elements from DOM', async ({ page }) => {
      // Verify clones exist before destroy
      const clonesBefore = await page.locator('[data-testid="looper-destroy"] [data-looper-clone]').count()
      expect(clonesBefore).toBeGreaterThan(0)

      // Destroy the looper
      await page.locator('[data-testid="looper-destroy"]').evaluate(el => {
        el.$loop.destroy()
      })

      // Verify clones are removed
      const clonesAfter = await page.locator('[data-testid="looper-destroy"] [data-looper-clone]').count()
      expect(clonesAfter).toBe(0)
    })

    test('destroy clears inline styles on track element', async ({ page }) => {
      // Verify will-change is set
      const willChangeBefore = await page.locator('[data-testid="looper-destroy"] [data-looper]').evaluate(
        el => getComputedStyle(el).willChange
      )
      expect(willChangeBefore).toBe('transform')

      // Destroy the looper
      await page.locator('[data-testid="looper-destroy"]').evaluate(el => {
        el.$loop.destroy()
      })

      // Verify will-change is cleared
      const willChangeAfter = await page.locator('[data-testid="looper-destroy"] [data-looper]').evaluate(
        el => el.style.willChange
      )
      expect(willChangeAfter).toBe('')
    })

    test('destroy stops crawl animation', async ({ page }) => {
      // Record position
      const positionBefore = await page.locator('[data-testid="looper-destroy"]').evaluate(el => {
        return el.$loop.position.get()
      })

      // Destroy the looper
      await page.locator('[data-testid="looper-destroy"]').evaluate(el => {
        el.$loop.destroy()
      })

      // Wait and check position hasn't changed
      await page.waitForTimeout(1000)

      const positionAfter = await page.locator('[data-testid="looper-destroy"]').evaluate(el => {
        // Position motionValue is destroyed, but we can check the track transform
        const track = el.querySelector('[data-looper]')
        return track.style.transform
      })

      // Track transform should be cleared after destroy
      expect(positionAfter).toBe('')
    })

    test('no errors after destroy + interaction', async ({ page }) => {
      const errors = []
      page.on('pageerror', error => errors.push(error.message))

      // Destroy the looper
      await page.locator('[data-testid="looper-destroy"]').evaluate(el => {
        el.$loop.destroy()
      })

      // Attempt drag gesture on the element
      const box = await page.locator('[data-testid="looper-destroy"]').boundingBox()
      const startX = box.x + box.width / 2
      const startY = box.y + box.height / 2

      await page.mouse.move(startX, startY)
      await page.mouse.down()
      await page.mouse.move(startX - 200, startY, { steps: 10 })
      await page.mouse.up()

      await page.waitForTimeout(500)

      // Verify no console errors thrown
      expect(errors).toHaveLength(0)
    })
  })

  test.describe('Many Items (No Clones)', () => {
    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'many', 'looper-many')
    })

    test('looper with many items may not need clones', async ({ page }) => {
      const state = await getLooperState(page, 'looper-many')
      expect(state.originalCount).toBe(15)
      expect(state.totalItems).toBeGreaterThanOrEqual(15)
    })

    test('many items looper still crawls smoothly', async ({ page }) => {
      const initialState = await getLooperState(page, 'looper-many')

      await page.waitForTimeout(2000)

      const newState = await getLooperState(page, 'looper-many')
      expect(newState.position).not.toBe(initialState.position)
    })
  })

  test.describe('Stack Effect', () => {
    const SNAP = 'looper-stack-deck-snap'

    test.beforeEach(async ({ page }) => {
      await gotoLooper(page, 'stack', SNAP)
    })

    /**
     * On the (non-crawling) snap row: switch to a preset, find the item resting
     * at the start edge, move the row by `slots` slots and report that item
     */
    async function moveRestingItem(page, preset, slots) {
      return page.locator(`[data-testid="${SNAP}"]`).evaluate(
        async (el, [preset, slots]) => {
          const loop = el.$loop
          loop.effects[0].set(preset)
          const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
          await nextFrame()

          const wrapper = el.querySelector('[data-looper-container]')
          const edge = wrapper.getBoundingClientRect().left + parseFloat(getComputedStyle(wrapper).paddingLeft)
          const items = Array.from(el.querySelectorAll('[data-looper-item]'))
          const resting = items.find(
            i => Math.abs(i.getBoundingClientRect().left - edge) < 1 && i.style.zIndex === ''
          )
          const slot = resting.offsetWidth + parseFloat(getComputedStyle(el.querySelector('[data-looper]')).gap)

          loop.position.set(loop.position.get() + slot * slots)
          await nextFrame()

          const rect = resting.getBoundingClientRect()
          return {
            edge,
            left: rect.left,
            width: rect.width,
            fullWidth: resting.offsetWidth,
            zIndex: resting.style.zIndex,
            transform: resting.style.transform,
            visibility: resting.style.visibility,
            opacity: resting.style.opacity,
          }
        },
        [preset, slots]
      )
    }

    test('applies only to loopers with data-looper-stack', async ({ page }) => {
      const counts = await page.evaluate(() => ({
        deck: document.querySelector('[data-testid="looper-stack-deck"]').$loop.effects.length,
        plain: document.querySelector('[data-testid="looper-stack-plain"]').$loop.effects.length,
        plainStyled: Array.from(
          document.querySelectorAll('[data-testid="looper-stack-plain"] [data-looper-item]')
        ).filter(i => i.style.zIndex || i.style.transformOrigin || i.style.visibility).length,
      }))
      expect(counts.deck).toBe(1)
      expect(counts.plain).toBe(0)
      expect(counts.plainStyled).toBe(0)
    })

    test('the attribute value picks the preset', async ({ page }) => {
      const settings = await page.evaluate(() =>
        ['tuck', 'deck', 'hinge'].map(
          id => document.querySelector(`[data-testid="looper-stack-${id}"]`).$loop.effects[0].settings
        )
      )
      expect(settings[0].offset).toBe(0)
      expect(settings[1].maxDepth).toBe(3)
      expect(settings[2].rotate).toBe(80)
    })

    test('tuck holds an item at the edge and shrinks it behind its neighbour', async ({ page }) => {
      const r = await moveRestingItem(page, 'tuck', 0.5)
      expect(Math.abs(r.left - r.edge)).toBeLessThan(1.5)
      expect(r.width).toBeLessThan(r.fullWidth)
      expect(r.width).toBeGreaterThan(r.fullWidth * 0.85)
      expect(Number(r.zIndex)).toBeLessThan(0)
      expect(r.visibility).toBe('')
    })

    test('an item past maxDepth is hidden', async ({ page }) => {
      const r = await moveRestingItem(page, 'tuck', 1.5)
      expect(r.visibility).toBe('hidden')
    })

    test('recede fades the item as it goes', async ({ page }) => {
      const r = await moveRestingItem(page, 'recede', 0.5)
      expect(Number(r.opacity)).toBeGreaterThan(0)
      expect(Number(r.opacity)).toBeLessThan(1)
    })

    test('hinge turns the item away on rotateY', async ({ page }) => {
      const r = await moveRestingItem(page, 'hinge', 0.3)
      expect(r.transform).toContain('rotateY(')
    })

    test('destroy removes stack styles', async ({ page }) => {
      await moveRestingItem(page, 'deck', 1.5)
      const leftover = await page.locator(`[data-testid="${SNAP}"]`).evaluate(el => {
        el.$loop.destroy()
        return Array.from(el.querySelectorAll('[data-looper-item]')).filter(
          i => i.style.zIndex || i.style.transformOrigin || i.style.visibility || i.style.opacity || i.style.filter
        ).length
      })
      expect(leftover).toBe(0)
    })
  })

  test.describe('Item markers', () => {
    // data-looper-item and the older data-panner-item must behave the same
    const CASES = [
      { marker: 'data-looper-item', page: 'basic', testId: 'looper-basic' },
      { marker: 'data-panner-item', page: 'panner', testId: 'looper-panner' },
    ]

    const crawlSpeed = (page, testId) =>
      page.locator(`[data-testid="${testId}"]`).evaluate(el => el.$loop.animation.speed)

    for (const { marker, page: pageName, testId } of CASES) {
      test(`hover eases the crawl down and back up with ${marker}`, async ({ page }) => {
        await gotoLooper(page, pageName, testId)

        // Put the pointer just inside the left edge of a fully visible card, so
        // the card keeps passing under it while it crawls left
        const point = await page.locator(`[data-testid="${testId}"]`).evaluate((el, marker) => {
          const card = Array.from(el.querySelectorAll(`[${marker}]`))
            .map(item => item.getBoundingClientRect())
            .find(rect => rect.left > 100 && rect.right < window.innerWidth - 100)
          return { x: card.left + 20, y: card.top + card.height / 2 }
        }, marker)

        expect(await crawlSpeed(page, testId)).toBeCloseTo(1, 1)

        await page.mouse.move(point.x, point.y)
        await page.waitForTimeout(1000) // ease.mouseOver.duration is 0.75s
        expect(await crawlSpeed(page, testId)).toBeLessThan(0.4)

        await page.mouse.move(5, 5)
        await page.waitForTimeout(1000) // ease.mouseOut.duration is 0.75s
        expect(await crawlSpeed(page, testId)).toBeGreaterThan(0.9)
      })

      test(`items ignore the pointer while dragging with ${marker}`, async ({ page }) => {
        await gotoLooper(page, pageName, testId)

        const pointerEvents = await page.locator(`[data-testid="${testId}"]`).evaluate((el, marker) => {
          const track = el.querySelector('[data-looper]')
          const item = track.querySelector(`[${marker}]`)
          const before = getComputedStyle(item).pointerEvents
          track.classList.add('looper-dragging')
          const during = getComputedStyle(item).pointerEvents
          track.classList.remove('looper-dragging')
          return { before, during }
        }, marker)

        expect(pointerEvents).toEqual({ before: 'auto', during: 'none' })
      })
    }
  })
})
