import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Diagnostic counts of actual GPU commands in the production mobile view.
// The virtual animation clock is stepped by 1ms to sample equivalent views,
// not to benchmark real FPS; every draw call still reaches WebGL.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/tmp/chromium',
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--no-sandbox',
  ],
})
const page = await browser.newPage({
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
  viewport: { width: 844, height: 390 },
})
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.addInitScript(() => {
  localStorage.setItem('ct.quality', 'Средняя')
  localStorage.setItem('ct.touch', 'true')
  let queue = [],
    clock,
    id = 0,
    counts = null
  const cancelled = new Set()
  window.requestAnimationFrame = (fn) => {
    queue.push([++id, fn])
    return id
  }
  window.cancelAnimationFrame = (key) => cancelled.add(key)
  for (const name of [
    'drawElements',
    'drawArrays',
    'drawElementsInstanced',
    'drawArraysInstanced',
  ]) {
    const native = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...a) {
      if (counts) {
        counts.calls++
        const vertices = name.startsWith('drawElements') ? a[1] : a[2]
        const instances = name.endsWith('Instanced')
          ? a[name.startsWith('drawElements') ? 4 : 3]
          : 1
        if (a[0] === this.TRIANGLES)
          counts.triangles += (vertices / 3) * instances
        counts.instances += instances
      }
      return native.apply(this, a)
    }
  }
  window.drawFrame = () => {
    clock ??= performance.now()
    const batch = queue
    queue = []
    counts = { calls: 0, triangles: 0, instances: 0 }
    clock += 1
    try {
      for (const [key, fn] of batch) if (!cancelled.delete(key)) fn(clock)
      return { ...counts }
    } finally {
      counts = null
    }
  }
})
try {
  const url = new URL(
    process.env.QASR_URL || 'http://127.0.0.1:4173/Countertops/',
  )
  url.searchParams.set('mode', 'match')
  url.searchParams.set('team', 'ct')
  await page.goto(url.href)
  await page.locator('#loading').waitFor({ state: 'detached', timeout: 90000 })
  const draw = () => page.evaluate(() => window.drawFrame())
  await draw()
  await draw()
  const samples = []
  for (let i = 0; i < 6; i++) samples.push(await draw())
  const group = (pick) => samples.filter((_, i) => i % 2 === pick)
  const mean = (rows, key) => rows.reduce((n, r) => n + r[key], 0) / rows.length
  const a = group(0),
    b = group(1),
    fresh = mean(a, 'calls') > mean(b, 'calls') ? a : b,
    retained = fresh === a ? b : a
  const averaged = (rows) => ({
    calls: mean(rows, 'calls'),
    triangles: mean(rows, 'triangles'),
  })
  const freshMean = averaged(fresh),
    retainedMean = averaged(retained)
  console.log(
    JSON.stringify(
      {
        mode: 'medium',
        samples,
        refreshShadow: freshMean,
        reuseShadow: retainedMean,
        averageCadence: {
          calls: (freshMean.calls + retainedMean.calls) / 2,
          triangles: (freshMean.triangles + retainedMean.triangles) / 2,
        },
        reductions: {
          calls:
            1 - (freshMean.calls + retainedMean.calls) / 2 / freshMean.calls,
          triangles:
            1 -
            (freshMean.triangles + retainedMean.triangles) /
              2 /
              freshMean.triangles,
        },
      },
      null,
      2,
    ),
  )
  assert.ok(
    retainedMean.calls < freshMean.calls,
    'every second frame must avoid shadow draw calls',
  )
  assert.ok(
    retainedMean.triangles < freshMean.triangles,
    'every second frame must avoid shadow triangles',
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
