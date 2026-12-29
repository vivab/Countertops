import assert from 'node:assert/strict'
import { chromium } from 'playwright'

// Tests real browser keyboard events in the production training entry point.
// Deterministic simulation time is not a measurement of device FPS.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'],
})
const page = await browser.newPage({ viewport: { width: 844, height: 390 } })
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))
page.on('crash', () => errors.push('Browser page crashed'))
await page.addInitScript(() => {
  localStorage.setItem('ct.quality', 'Низкая')
  let now, queue = []
  window.requestAnimationFrame = (f) => {
    queue.push(f)
    return queue.length
  }
  window.stepGame = (n = 1) => {
    now ??= performance.now()
    for (let i = 0; i < n; i++) {
      const callbacks = queue
      queue = []
      now += 150
      callbacks.forEach((f) => f(now))
    }
  }
})
const tick = (n = 1) => page.evaluate((n) => window.stepGame(n), n)
const gap = () => page.locator('#sight').evaluate((node) =>
  parseFloat(node.style.getPropertyValue('--gap')),
)
try {
  const url = new URL(process.env.QASR_URL || 'http://127.0.0.1:3000/Countertops/')
  url.searchParams.set('mode', 'training')
  await page.goto(url.href)
  await page.waitForSelector('#loading', { state: 'detached', timeout: 60000 })
  await tick(5)
  const standing = await gap()
  assert.ok(Number.isFinite(standing))
  for (const [first, second] of [['c', 'Control'], ['Control', 'c']]) {
    await page.keyboard.down(first)
    await page.keyboard.down(second)
    await tick(3)
    const crouched = await gap()
    assert.ok(crouched < standing - 0.02, 'both physical crouch keys lower the stance')
    await page.keyboard.up(first)
    await tick(3)
    assert.ok(Math.abs((await gap()) - crouched) < 1e-5,
      'releasing one physical alias must not release the other')
    await page.keyboard.up(second)
    await tick(3)
    assert.ok(Math.abs((await gap()) - standing) < 1e-5,
      'releasing the last physical alias restores standing')
  }
  assert.deepEqual(errors, [])
  console.log('PASS independent keyboard aliases and complete key release')
} finally {
  await browser.close()
}
