import { chromium } from 'playwright'

export async function mobileClock(
  defaultURL = 'http://127.0.0.1:4173/Countertops/',
) {
  // The game entry point, inputs, shop, physics, inventory and real time-step
  // simulation stay intact. Only the animation clock is deterministic; skip
  // intermediate raster calls between checkpoints when fast-forwarding.
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: [
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      '--no-sandbox',
    ],
  })
  const base = new URL(process.env.QASR_URL || defaultURL)
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    viewport: { width: 844, height: 390 },
  })
  page.setDefaultTimeout(Number(process.env.QASR_TIMEOUT || 15000))
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('crash', () => errors.push('Page crashed'))
  await page.addInitScript(() => {
    localStorage.setItem('ct.quality', 'Низкая')
    localStorage.setItem('ct.touch', 'true')
    let queue = [],
      clock,
      id = 0
    const cancelled = new Set()
    window.requestAnimationFrame = (fn) => {
      queue.push([++id, fn])
      return id
    }
    window.cancelAnimationFrame = (id) => {
      cancelled.add(id)
    }
    for (const key of [
      'drawElements',
      'drawArrays',
      'drawElementsInstanced',
      'drawArraysInstanced',
    ]) {
      const proto = WebGL2RenderingContext.prototype,
        native = proto[key]
      proto[key] = function (...args) {
        if (!window.testSkipRaster) return native.apply(this, args)
      }
    }
    window.testTick = (n, fast) => {
      clock ??= performance.now()
      window.testSkipRaster = fast
      try {
        for (let i = 0; i < n; i++) {
          clock += 150
          const set = queue
          queue = []
          for (const [id, fn] of set) if (!cancelled.delete(id)) fn(clock)
        }
      } finally {
        window.testSkipRaster = false
      }
    }
  })
  const $ = (s) => page.locator(s),
    tap = (s) => $(s).tap()
  const tick = (n = 1, fast = true) =>
    page.evaluate(([n, f]) => window.testTick(n, f), [n, fast])
  const ready = async () => {
    await $('#loading').waitFor({ state: 'detached', timeout: 90000 })
    await tick(1, false)
  }
  const read = (s) => $(s).innerText()
  return { browser, page, errors, base, $, tap, tick, ready, read }
}
