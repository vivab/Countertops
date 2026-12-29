import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--no-sandbox'],
})
const page = await browser.newPage({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
})
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))
await page.addInitScript(() => {
  localStorage.setItem('ct.quality', 'Низкая')
  localStorage.setItem('ct.touch', 'true')
  let queue = [], now
  window.requestAnimationFrame = (f) => queue.push(f)
  window.qasrStep = (frames) => {
    now ??= performance.now()
    for (let i = 0; i < frames; i++) {
      const current = queue
      queue = []
      now += 150
      current.forEach((f) => f(now))
    }
  }
  // Emulate the browser's visibility notification (headless tabs do not
  // consistently become hidden when another tab gains focus).
  let forcedHidden = false
  const getHidden = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden')?.get
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => forcedHidden || !!getHidden?.call(document),
  })
  window.qasrSetHidden = (hidden) => {
    forcedHidden = hidden
    document.dispatchEvent(new Event('visibilitychange'))
  }
})
const base = process.env.QASR_URL || 'http://127.0.0.1:3000/Countertops/'
const url = new URL(base)
url.searchParams.set('mode', 'match')
url.searchParams.set('team', 't')
const step = (frames) => page.evaluate((n) => window.qasrStep(n), frames)
const timer = () => page.locator('#round-timer').textContent()
try {
  await page.goto(url.href)
  await page.waitForSelector('#loading', { state: 'detached', timeout: 60000 })
  await step(2)
  const minimapPlayer = () => page.locator('#qasr-minimap').evaluate((canvas) => {
    const { width, height } = canvas
    const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data
    let x = 0, y = 0, count = 0
    // The local player alone is drawn pure white; labels/zones use warm colors.
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] >= 250 && pixels[i + 1] >= 250 && pixels[i + 2] >= 250 && pixels[i + 3] > 200) {
        const n = i / 4
        x += n % width
        y += Math.floor(n / width)
        count++
      }
    }
    return count ? [x / count, y / count] : null
  })
  const beforeMovement = await minimapPlayer()
  assert.ok(beforeMovement, 'player marker missing')
  const session = await page.context().newCDPSession(page)
  const box = await page.locator('#stick').boundingBox()
  const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
  const contact = { id: 5, x: box.x + box.width / 2, y: box.y + box.height / 2 }
  // Start a real touch drag, then rotate before the first movement step.
  await touch('touchStart', [contact])
  await touch('touchMove', [{ ...contact, y: contact.y - 28 }])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('#rotate').waitFor({ state: 'visible' })
  const beforePortrait = await timer()
  await step(18)
  assert.equal(await timer(), beforePortrait, 'timer ran behind portrait rotate overlay')
  await touch('touchCancel', [])
  await page.setViewportSize({ width: 844, height: 390 })
  await page.locator('#rotate').waitFor({ state: 'hidden' })
  await step(12)
  assert.notEqual(await timer(), beforePortrait, 'timer did not resume after landscape')
  await page.waitForTimeout(120)
  await step(1)
  const afterMovement = await minimapPlayer()
  assert.ok(afterMovement && Math.hypot(afterMovement[0] - beforeMovement[0], afterMovement[1] - beforeMovement[1]) < 0.8,
    'joystick movement survived rotation')

  await page.evaluate(() => window.qasrSetHidden(true))
  const beforeHidden = await timer()
  await step(18)
  assert.equal(await timer(), beforeHidden, 'timer ran while app was hidden')
  await page.evaluate(() => window.qasrSetHidden(false))
  await step(12)
  assert.notEqual(await timer(), beforeHidden, 'timer did not resume after visibility return')
  url.searchParams.set('mode', 'training')
  await page.goto(url.href)
  await page.waitForSelector('#loading', { state: 'detached', timeout: 60000 })
  await step(2)
  await page.locator('#duck').tap()
  await step(3)
  assert.ok(await page.locator('#duck').evaluate((b) => b.classList.contains('active')))
  await page.locator('#options').tap()
  await page.locator('#reset').tap()
  await step(3)
  assert.equal(await page.locator('#duck').evaluate((b) => b.classList.contains('active')), false)
  assert.deepEqual(errors, [])
  console.log('PASS QASR portrait/landscape, visibility pause/resume and training crouch reset')
} finally {
  await browser.close()
}
