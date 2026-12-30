import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
// Real rendered game frames, advanced at a fixed simulation interval so the
// animation demo is smooth irrespective of host software WebGL speed.
const base = new URL(
    process.env.QASR_URL || 'http://127.0.0.1:4180/Countertops/',
  ),
  out = process.env.CAPTURES || '/tmp/ct081-motion',
  fps = Number(process.env.RECORD_FPS || 15)
await mkdir(out, { recursive: true })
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
  viewport: { width: 844, height: 390 },
  deviceScaleFactor: 1,
})
const errors = [],
  requests = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('request', (r) => {
  if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== base.origin)
    requests.push(r.url())
})
await page.addInitScript(() => {
  localStorage.setItem('ct.quality', 'Средняя')
  localStorage.setItem('ct.touch', 'true')
  let q = [],
    t,
    id = 0
  const cancelled = new Set()
  window.requestAnimationFrame = (f) => {
    q.push([++id, f])
    return id
  }
  window.cancelAnimationFrame = (i) => cancelled.add(i)
  const contexts = new Set()
  let fast = false
  for (const name of [
    'drawElements',
    'drawArrays',
    'drawElementsInstanced',
    'drawArraysInstanced',
  ]) {
    const fn = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...args) {
      contexts.add(this)
      if (!fast) return fn.apply(this, args)
    }
  }
  window.captureTick = (n, ms, skip = false) => {
    t ??= performance.now()
    fast = skip
    try {
      for (let i = 0; i < n; i++) {
        t += ms
        const batch = q
        q = []
        for (const [id, f] of batch) {
          if (!cancelled.delete(id)) f(t)
        }
      }
    } finally {
      fast = false
    }
    return [...contexts].map((c) => c.getError())
  }
})
const tick = (n = 1, skip = false, ms = 1000 / fps) =>
  page.evaluate(
    ([n, ms, skip]) => window.captureTick(n, ms, skip),
    [n, ms, skip],
  )
let frames = 0
const save = async () => {
  const gl = await tick()
  assert.ok(gl.every((v) => v === 0))
  await page.screenshot({
    path: `${out}/frame-${String(frames++).padStart(4, '0')}.png`,
    animations: 'allow',
  })
}
const advance = async (n) => {
  for (let i = 0; i < n; i++) await save()
}
const $ = (s) => page.locator(s)
try {
  const url = new URL(base)
  url.searchParams.set('mode', 'training')
  url.searchParams.set('team', 'ct')
  await page.goto(url.href)
  await $('#loading').waitFor({ state: 'detached', timeout: 90000 })
  await tick(8, true)
  // Verify we record the actually downloaded visual model, not its fallback.
  const waitArt = async (id) => {
    for (let i = 0; i < 60; i++) {
      await tick(1, true)
      const art = await $('#game').evaluate((e) => [
        e.dataset.weaponId,
        e.dataset.weaponArt,
      ])
      if (art[0] === id && art[1] === 'downloaded') return
      await page.waitForTimeout(70)
    }
    throw new Error('Model not ready: ' + id)
  }
  await waitArt('m4')
  await tick(10, true)
  await advance(5)
  assert.equal(await $('#reload').getAttribute('data-icon'), 'inspect')
  await $('#reload').tap()
  await advance(Math.ceil(2.5 * fps) + 3)
  // Select existing sidearm using normal game's radial control and let its
  // draw transition run entirely through the production animation loop.
  await $('#weapon-select').tap()
  await $('#weapon-wheel [data-slot="1"]').tap()
  await advance(Math.ceil(0.75 * fps))
  await waitArt('usp')
  await tick(2, true)
  await advance(3)
  assert.equal(await $('#reload').getAttribute('data-icon'), 'inspect')
  await $('#reload').tap()
  await advance(Math.ceil(1.95 * fps) + 3)
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log('actual rendered frames', frames, 'at', fps, 'fps')
} finally {
  await writeFile(
    `${out}/report.json`,
    JSON.stringify({ frames, fps, errors, requests }, null, 2),
  )
  await browser.close()
}
