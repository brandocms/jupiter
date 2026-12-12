// Run against one or more standalone builds with the same Chromium and fixtures.
import { chromium } from '@playwright/test'

async function measure(browser, path) {
  const page = await browser.newPage()
  await page.addScriptTag({ path })
  const session = await page.context().newCDPSession(page)
  await session.send('Performance.enable')
  const layouts = async () => {
    const { metrics } = await session.send('Performance.getMetrics')
    return metrics.find(metric => metric.name === 'LayoutCount').value
  }

  await page.evaluate(() => {
    const items = [18, 26, 15, 20, 28, 22].map(h => `<i style="width:40px;height:${h}px"></i>`).join('')
    document.body.innerHTML = `<div data-eq-height-elements style="display:flex;align-items:start">${items}</div>`.repeat(60)
    const eq = new window.Jupiter.EqualHeightElements({}, 'i')
    window.resizeRows = () => {
      eq.initialize()
      // Include the final layout even if no subsequent read forced it.
      return document.body.offsetHeight
    }
    for (let i = 0; i < 5; i++) window.resizeRows()
  })
  const before = await layouts()
  const times = await page.evaluate(() => Array.from({ length: 31 }, () => {
    const start = performance.now()
    window.resizeRows()
    return performance.now() - start
  }))
  const layoutCount = await layouts() - before
  times.sort((a, b) => a - b)

  const row = await page.evaluate(async () => {
    const { Looper, LooperStack } = window.Jupiter
    function create(effects) {
      const cards = '<i data-looper-item style="flex:0 0 100px;height:20px"></i>'.repeat(20)
      document.body.innerHTML = `<section data-moonwalk-run="loop">
        <div data-looper-container style="overflow:hidden;width:400px">
          <div data-looper style="display:flex;position:relative">${cards}</div>
        </div></section>`
      return new Looper({ state: { revealed: true } }, { effects, crawl: false, draggable: false, onReveal() {} })
    }
    const plain = create([])
    const cards = plain.loopers[0].items.length
    plain.destroy()

    const stacked = create([new LooperStack({ all: true })])
    const [stack] = stacked.loopers[0].effects
    let calls = 0
    const render = stack.render.bind(stack)
    stack.render = (...args) => {
      calls++
      render(...args)
    }
    for (let i = 0; i < 30; i++) await new Promise(resolve => requestAnimationFrame(resolve))
    stacked.destroy()
    return { cards, 'idle item renders / 30 frames': calls }
  })
  await page.close()
  return {
    path,
    'median resize (ms)': +times[Math.floor(times.length / 2)].toFixed(2),
    'layouts / resize': layoutCount / times.length,
    ...row,
  }
}

const paths = process.argv.slice(2)
if (!paths.length) paths.push('test-pages/dist/jupiter.umd.js')
const browser = await chromium.launch()
try {
  const results = []
  for (const path of paths) results.push(await measure(browser, path))
  console.table(results)
} finally {
  await browser.close()
}
