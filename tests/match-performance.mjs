import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Sample real rAF timestamps and draw submissions in an active ten-player
// session. Never advance the clock or skip rasterization in this test.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.addInitScript(() => {
    localStorage.setItem('ct.quality', 'Низкая')
    localStorage.setItem('ct.touch', 'true')
    window.calls = 0
    for (const key of [
      'drawArrays',
      'drawElements',
      'drawArraysInstanced',
      'drawElementsInstanced',
    ]) {
      const original = WebGL2RenderingContext.prototype[key]
      WebGL2RenderingContext.prototype[key] = function (...args) {
        window.calls++
        return original.apply(this, args)
      }
    }
  })
  const base = process.env.QASR_URL || 'http://127.0.0.1:4173/Countertops/'
  await page.goto(new URL('?mode=tdm&team=ct', base).href)
  await page.locator('#loading').waitFor({ state: 'detached', timeout: 90000 })
  const data = await page.evaluate(async () => {
    const game = document.getElementById('game'),
      gl = game.getContext('webgl2')
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = gl.getParameter(
      debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER,
    )
    const frame = () => new Promise(requestAnimationFrame)
    for (let i = 0; i < 12; i++) await frame()
    let last = await frame(),
      ten = 0,
      draws = 0
    const times = []
    window.calls = 0
    for (let i = 0; i < 40; i++) {
      const now = await frame()
      if (
        ['ct-alive', 't-alive'].every(
          (id) => document.getElementById(id).textContent === '5/5',
        )
      )
        ten++
      times.push(now - last)
      draws += window.calls
      window.calls = 0
      last = now
    }
    const sorted = times.slice().sort((a, b) => a - b)
    return {
      renderer,
      frames: times.length,
      fullRosterFrames: ten,
      fps: (1000 * times.length) / times.reduce((a, b) => a + b),
      p50ms: sorted[19],
      p95ms: sorted[37],
      avgDraws: draws / times.length,
      viewport: [innerWidth, innerHeight],
      buffer: [game.width, game.height],
      quality: document.getElementById('quality').value,
      glError: gl.getError(),
    }
  })
  console.log(JSON.stringify(data, null, 2))
  assert.ok(data.fullRosterFrames > 0)
  assert.ok(data.avgDraws > 0)
  assert.equal(data.glError, 0)
  assert.deepEqual(errors, [])
  if (process.env.CAPTURES)
    await page.screenshot({ path: process.env.CAPTURES + '/tdm-5v5.png' })
} finally {
  await browser.close()
}
