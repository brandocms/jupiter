const { test, expect } = require('@playwright/test')

test.beforeEach(async ({ page }) => {
  await page.goto('/module-contracts.html')
})

test('nested options fill missing values without sharing defaults or replacing caller objects', async ({ page }) => {
  const result = await page.evaluate(() => {
    const { Looper, Breakpoints, _defaultsDeep } = window.contracts
    const app = { state: { revealed: true } }
    const mouseOver = { speed: 0 }
    const opts = { crawl: false, ease: { mouseOver, mouseOut: null } }
    const first = new Looper(app, opts)
    first.opts.speed.sm = 999
    first.opts.effects.push({})
    const second = new Looper(app)
    const names = ['tiny', undefined, 'medium']
    const bp = new Breakpoints(app, { breakpoints: names })
    return {
      identity: first.opts === opts && opts.ease.mouseOver === mouseOver && bp.opts.breakpoints === names,
      names, ease: opts.ease, crawl: opts.crawl, speed: second.opts.speed.sm, effects: second.opts.effects,
      merged: _defaultsDeep({ a: { b: 0 } }, { a: { b: 1, c: 2 } }, { a: { d: 3 } }),
    }
  })
  expect(result).toEqual({
    identity: true, names: ['tiny', 'sm', 'medium', 'lg'], crawl: false, speed: 0.1, effects: [],
    ease: { mouseOver: { speed: 0, duration: 0.75 }, mouseOut: null },
    merged: { a: { b: 0, c: 2, d: 3 } },
  })
})

async function setupRow(page) {
  await page.evaluate(() => {
    document.body.innerHTML = `<section data-moonwalk-run="loop">
      <div data-looper-container style="overflow:hidden;width:400px">
        <div data-looper style="display:flex;position:relative">
          ${'<i data-looper-item style="flex:0 0 100px;height:20px"></i>'.repeat(20)}
        </div>
      </div>
    </section>`
    window.makeRow = (effects = []) => new window.contracts.Looper(
      { state: { revealed: true } }, { effects, crawl: false, draggable: false, onReveal() {} }
    )
    window.nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))
  })
}

test('a looping row stays covered after large jumps and grows by original sets on resize', async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 720 })
  await setupRow(page)
  const result = await page.evaluate(async () => {
    const [loop] = window.makeRow().loopers
    const wrapper = document.querySelector('[data-looper-container]')
    const counts = []
    const gaps = []
    for (const width of [400, 900, 1700]) {
      wrapper.style.width = width + 'px'
      loop.refresh(true)
      counts.push(loop.items.length)
      for (const pos of [14050, -12050, 1999]) {
        loop.position.set(pos)
        await window.nextFrame()
        const { x, y } = wrapper.getBoundingClientRect()
        for (let i = 1; i < width; i += 25) {
          if (!document.elementFromPoint(x + i, y + 1)?.matches('[data-looper-item]')) gaps.push([width, pos, i])
        }
      }
    }
    return { counts, gaps }
  })
  expect(result).toEqual({ counts: [20, 40, 60], gaps: [] })
})

test('looping rows preserve spacing and card order across the copy threshold', async ({ page }) => {
  const failures = await page.evaluate(async () => {
    const failures = []
    // The track has no positioned ancestor. Its offset parent changes on first render.
    const cases = [
      { name: 'offset', sizes: Array(11).fill(100), left: 900 },
      { name: 'intrinsic', sizes: Array(20).fill(100), width: 'max-content' },
      { name: 'column gap', sizes: [100.5, 80, 180, 220.5, 151, 210, 230], gap: 17 },
      { name: 'short', sizes: [24] },
      { name: 'external center', sizes: [100, 170, 90], gap: 12, external: true },
    ]
    for (const { name, sizes, left = 0, width = 'auto', gap = 0, external } of cases) {
      document.body.innerHTML = `<section data-moonwalk-run="loop">
        <div data-looper-container style="overflow:hidden;width:400px;margin-left:${left}px">
          <div data-looper style="display:flex;width:${width};column-gap:${gap}px">
            ${sizes.map((w, i) => `<i data-looper-item data-id="${i}" style="flex:0 0 ${w}px;height:20px"></i>`).join('')}
          </div>
        </div></section>`
      const wrapper = document.querySelector('[data-looper-container]')
      const module = new window.contracts.Looper({ state: { revealed: true } }, {
        crawl: false, draggable: false, center: external ? wrapper : false, onReveal() {},
      })
      const [loop] = module.loopers
      const check = () => {
        const view = wrapper.getBoundingClientRect()
        const visible = loop.items.map(el => ({ id: +el.dataset.id, rect: el.getBoundingClientRect() }))
          .filter(({ rect }) => rect.right > view.left && rect.left < view.right)
          .sort((a, b) => a.rect.left - b.rect.left)
        if (!visible.length || visible[0].rect.left > view.left + gap + 0.5 ||
            visible.at(-1).rect.right < view.right - gap - 0.5) failures.push(name + ' blank edge')
        for (let i = 1; i < visible.length; i++) {
          const prev = visible[i - 1]
          const curr = visible[i]
          if (curr.id !== (prev.id + 1) % sizes.length) failures.push(name + ' order')
          if (Math.abs(curr.rect.left - prev.rect.right - gap) > 0.5) failures.push(name + ' spacing')
        }
      }
      check()
      let expanded
      for (const w of [840, 400, 840]) {
        wrapper.style.width = w + 'px'
        loop.refresh(w === 400)
        if (expanded && loop.items.length !== expanded) failures.push(name + ' extra copies')
        expanded = loop.items.length
        for (const pos of [14037, -6219, 50]) {
          loop.position.set(pos)
          await new Promise(requestAnimationFrame)
          check()
        }
      }
      module.destroy()
      if (wrapper.querySelector('[data-looper-clone]')) failures.push(name + ' leftover copies')
    }
    return failures
  })
  expect(failures).toEqual([])
})

test('resizing respects a paused crawl and keeps a playing crawl moving', async ({ page }) => {
  await setupRow(page)
  const states = await page.evaluate(async () => {
    const module = new window.contracts.Looper({ state: { revealed: true } }, { crawl: true, onReveal() {} })
    const [loop] = module.loopers
    const wrapper = document.querySelector('[data-looper-container]')
    loop.pause()
    const start = loop.position.get()
    wrapper.style.width = '1000px'
    loop.refresh(true)
    await window.nextFrame()
    await window.nextFrame()
    const paused = loop.position.get() === start
    loop.play()
    wrapper.style.width = '500px'
    loop.refresh(true)
    await window.nextFrame()
    await window.nextFrame()
    const playing = loop.position.get() > start
    module.destroy()
    return { paused, playing }
  })
  expect(states).toEqual({ paused: true, playing: true })
})

test('a wide middle card stays visible across a backwards wrap', async ({ page }) => {
  await setupRow(page)
  const covered = await page.evaluate(async () => {
    document.querySelectorAll('[data-looper-item]')[1].style.flexBasis = '2400px'
    const [loop] = window.makeRow().loopers
    loop.position.set(-2100)
    await window.nextFrame()
    const { x, y } = document.querySelector('[data-looper-container]').getBoundingClientRect()
    return document.elementFromPoint(x + 1, y + 1).matches('[data-looper-item]')
  })
  expect(covered).toBe(true)
})

test('LooperStack rests when idle, batches changes, repaints on retuning and cancels queued renders', async ({ page }) => {
  await setupRow(page)
  const counts = await page.evaluate(async () => {
    const module = window.makeRow([new window.contracts.LooperStack({ all: true })])
    const [loop] = module.loopers
    const [stack] = loop.effects
    let passes = 0
    const render = stack.render.bind(stack)
    stack.render = (item, ...args) => {
      if (item.index === 0) passes++
      render(item, ...args)
    }
    await window.nextFrame()
    await window.nextFrame()
    const idle = passes
    loop.position.set(50)
    loop.position.set(100)
    await window.nextFrame()
    const moved = passes
    stack.set('deck')
    const retuned = passes
    loop.position.set(200)
    module.destroy()
    await window.nextFrame()
    return [idle, moved, retuned, passes]
  })
  expect(counts).toEqual([0, 1, 2, 2])
})

test('custom effects still receive frames while the position is stationary', async ({ page }) => {
  await setupRow(page)
  const passes = await page.evaluate(async () => {
    let count = 0
    const module = window.makeRow([{ attach: () => ({ render(item) { if (!item.index) count++ } }) }])
    count = 0
    await window.nextFrame()
    await window.nextFrame()
    const before = count
    module.destroy()
    await window.nextFrame()
    return [before, count]
  })
  expect(passes[0]).toBeGreaterThan(0)
  expect(passes[1]).toBe(passes[0])
})

test('equal heights measure all canvases together and keep their rows separate', async ({ page }) => {
  const result = await page.evaluate(() => {
    document.body.style.display = 'flex'
    document.body.innerHTML = [30, 60].map(height => `
      <div data-eq-height-elements style="display:flex;align-items:start">
        <i style="height:10px"></i><i style="height:${height}px"></i>
      </div>`).join('')
    const items = [...document.querySelectorAll('i')]
    const eq = new window.contracts.EqualHeightElements({}, 'i')
    let interleaved = false
    for (const el of items) {
      const measure = el.getBoundingClientRect.bind(el)
      el.getBoundingClientRect = () => {
        if (items.some(item => item.style.minHeight)) interleaved = true
        return measure()
      }
    }
    items[1].style.height = '20px'
    eq.initialize()
    return { interleaved, heights: items.map(el => el.style.minHeight) }
  })
  expect(result).toEqual({ interleaved: false, heights: ['20px', '20px', '60px', '60px'] })
})

test('Toggler measures all panels before animating and only completes the last transition', async ({ page }) => {
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<button data-toggle-trigger></button>' +
      '<article data-toggle-content><p>Content</p></article>'.repeat(2)
    const events = []
    const toggler = new window.contracts.Toggler({}, document.body, {
      onOpen: () => events.push('open'), onClose: () => events.push('close'),
    })
    for (const el of toggler.content) {
      Object.defineProperty(el, 'scrollHeight', { get() { events.push('read'); return 100 } })
      const animate = el.animate.bind(el)
      el.animate = (...args) => { events.push('animate'); return animate(...args) }
    }
    toggler.onClick()
    toggler.onClick()
    toggler.onClick()
    for (const animation of document.getAnimations()) animation.finish()
    await Promise.resolve()
    await Promise.resolve()
    return { events, heights: toggler.content.map(el => el.style.height) }
  })
  const pass = ['read', 'read', 'animate', 'animate']
  expect(result).toEqual({ events: [...pass, ...pass, ...pass, 'open'], heights: ['auto', 'auto'] })
})

test('Application measures scroll height once per resize and isolates its breakpoint list', async ({ page }) => {
  const result = await page.evaluate(() => {
    const { Application } = window.contracts
    const first = new Application()
    first.opts.breakpointConfig.breakpoints[0] = 'other'
    first.destroy()
    const app = new Application()
    let reads = 0
    Object.defineProperty(document.body, 'scrollHeight', { get() { reads++; return 950 } })
    app.onResize()
    const css = document.documentElement.style.getPropertyValue('--scroll-h')
    const name = app.opts.breakpointConfig.breakpoints[0]
    app.destroy()
    return { reads, css, height: app.size.scrollHeight, name }
  })
  expect(result).toEqual({ reads: 1, css: '950px', height: 950, name: 'iphone' })
})

test('Dropdown finds an external menu and measures it with partial nested options', async ({ page }) => {
  const result = await page.evaluate(() => {
    document.body.innerHTML = `<button data-dropdown-trigger data-dropdown-target="#external"></button>
      <ul data-dropdown-menu id="external"><li>Item</li></ul>`
    const dropdown = new window.contracts.Dropdown({}, {
      el: document.querySelector('button'), tweens: { items: { stagger: 0 } },
    })
    const { menu, menuItems } = dropdown.elements
    menu.style.display = 'block'
    menu.style.height = '36px'
    dropdown.positionMenu()
    return {
      height: menu.style.getPropertyValue('--dropdown-menu-height'),
      placement: menu.dataset.dropdownPlacement, count: menuItems.length, tween: dropdown.opts.tweens.items,
    }
  })
  expect(result).toEqual({
    height: '36px', placement: 'bottom', count: 1, tween: { duration: 0.2, autoAlpha: 0, stagger: 0 },
  })
})
