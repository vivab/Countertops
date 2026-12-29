import assert from 'node:assert/strict'
import { chromium } from 'playwright'

// Runs against the real production entry point with touch emulation.
// Time is stepped deterministically; this is not a real-device FPS measurement.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--no-sandbox',
  ],
})
const page = await browser.newPage({
  viewport: { width: 568, height: 320 },
  hasTouch: true,
  isMobile: true,
})
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.addInitScript(() => {
  localStorage.setItem('ct.quality', '0')
  localStorage.setItem('ct.team', 'invalid')
  let queue = [],
    now
  window.requestAnimationFrame = (f) => {
    queue.push(f)
    return queue.length
  }
  window.stepInput = (frames = 1) => {
    now ??= performance.now()
    for (let i = 0; i < frames; i++) {
      const callbacks = queue
      queue = []
      now += 150
      callbacks.forEach((f) => f(now))
    }
  }
  window.stickPointer = null
  window.stickLost = false
  window.inputEvents = []
  for (const kind of [
    'pointerdown',
    'pointerup',
    'pointercancel',
    'lostpointercapture',
  ]) {
    document.addEventListener(
      kind,
      (event) =>
        window.inputEvents.push([kind, event.target.id, event.pointerId]),
      true,
    )
  }
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.target.id === 'stick') window.stickPointer = event.pointerId
    },
    true,
  )
  document.addEventListener(
    'lostpointercapture',
    (event) => {
      if (event.target.id === 'stick') window.stickLost = true
    },
    true,
  )
})
try {
  const url = new URL(
    process.env.QASR_URL || 'http://127.0.0.1:3000/Countertops/',
  )
  url.searchParams.set('mode', 'training')
  await page.goto(url.href)
  await page.waitForSelector('#loading', {
    state: 'detached',
    timeout: 60000,
  })
  const tick = (n = 1) => page.evaluate((n) => window.stepInput(n), n)
  await tick(5) // Initial draw animation must finish before testing a cancelled fire tap.
  assert.ok(
    await page.locator('#quality').evaluate((el) => el.selectedIndex >= 0),
  )
  assert.ok(await page.locator('#team').evaluate((el) => el.selectedIndex >= 0))
  assert.ok(
    await page.locator('#game').evaluate((el) => el.width > 0 && el.height > 0),
  )
  assert.equal(await page.locator('#quality').inputValue(), 'Средняя')
  assert.equal(
    await page.evaluate(() => localStorage.getItem('ct.quality')),
    null,
  )
  // Run the rest at low quality to keep the software renderer responsive.
  await page.locator('#options').tap()
  await page.locator('#quality').selectOption({ index: 0 })
  await page.locator('#resume').tap()
  await tick(2)
  const session = await page.context().newCDPSession(page)
  const touch = (type, touchPoints) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints })
  const center = async (id) => {
    const b = await page.locator(id).boundingBox()
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  const rounds = async () => Number(await page.locator('#rounds').textContent())
  const duck = await center('#duck')
  await touch('touchStart', [{ ...duck, id: 8 }])
  await touch('touchCancel', [])
  await page.waitForFunction(() =>
    window.inputEvents.some((e) => e[0] === 'pointercancel' && e[1] === 'duck'),
  )
  await tick()
  assert.equal(
    await page.locator('#duck').evaluate((e) => e.classList.contains('active')),
    false,
    'cancelled crouch tap must not toggle',
  )
  await touch('touchStart', [{ ...duck, id: 9 }])
  await touch('touchEnd', [])
  await page.waitForFunction(() =>
    document.getElementById('duck').classList.contains('active'),
  )
  await tick()
  await page.locator('#duck').tap()
  await page.waitForFunction(
    () => !document.getElementById('duck').classList.contains('active'),
  )
  const fire = await center('#fire')
  const before = await rounds()
  await touch('touchStart', [{ ...fire, id: 1 }])
  await touch('touchCancel', [])
  await page.waitForFunction(
    () =>
      window.inputEvents.some(
        (e) => e[0] === 'pointercancel' && e[1] === 'fire',
      ),
    {},
    { timeout: 5000, polling: 25 },
  )
  await tick()
  const cancelledTap = (await rounds()) === before
  console.log('Cancelled tap:', before, '→', await rounds())
  const beforeTap = await rounds()
  await tick(2)
  await touch('touchStart', [{ ...fire, id: 2 }])
  await touch('touchEnd', [])
  await page.waitForFunction(
    () =>
      window.inputEvents.some((e) => e[0] === 'pointerup' && e[1] === 'fire'),
    {},
    { timeout: 5000, polling: 25 },
  )
  await tick()
  assert.equal(await rounds(), beforeTap - 1, 'a completed tap must still work')

  const stick = await center('#stick')
  await tick(2)
  const points = [
    { x: stick.x, y: stick.y - 15, id: 3 },
    { ...fire, id: 4 },
  ]
  await touch('touchStart', points)
  points[0].y -= 10
  await touch('touchMove', points)
  await page.waitForFunction(
    () =>
      window.stickPointer !== null &&
      document.querySelector('#stick div').style.transform !== '',
    {},
    { timeout: 5000, polling: 25 },
  )
  await tick()
  const beforeLost = await rounds()
  assert.match(
    await page.locator('#stick div').getAttribute('style'),
    /translate/,
  )
  await page.evaluate(() => {
    const id = window.stickPointer
    assertCapture(id)
    function assertCapture(id) {
      const stick = document.getElementById('stick')
      if (id === null || !stick.hasPointerCapture(id))
        throw Error('stick capture unavailable')
      stick.releasePointerCapture(id)
    }
  })
  points[0].x += 12
  points[0].y -= 1
  await touch('touchMove', points)
  await tick(1)
  await page.waitForFunction(
    () => window.stickLost,
    {},
    { timeout: 5000, polling: 25 },
  )
  await tick(1)
  assert.ok(
    (await rounds()) < beforeLost,
    'losing the stick must not cancel the other held finger',
  )
  assert.equal(
    await page.evaluate(() => window.stickLost),
    true,
    'capture loss must actually occur',
  )
  const afterLoss = await page
    .locator('#stick div')
    .evaluate((e) => e.style.transform)
  console.log('Stick after lost capture:', JSON.stringify(afterLoss))
  const beforeCancel = await rounds()
  await touch('touchCancel', [])
  await page.waitForFunction(
    () =>
      window.inputEvents.filter(
        (e) => e[0] === 'pointercancel' && e[1] === 'fire',
      ).length >= 2,
    {},
    { timeout: 5000, polling: 25 },
  )
  await tick(4)
  assert.equal(
    await rounds(),
    beforeCancel,
    'cancelled held fire must not continue',
  )
  assert.deepEqual(errors, [])
  assert.ok(
    cancelledTap,
    'touchcancel before the next simulation tick must discard the queued tap',
  )
  assert.equal(
    afterLoss,
    '',
    'lostpointercapture must clear the stick immediately',
  )
  console.log('PASS mobile cancelled input, crouch and capture loss')
  // An inaccessible Storage API must not prevent launch or changing graphics.
  const storagePage = await browser.newPage({
    viewport: { width: 568, height: 320 },
    hasTouch: true,
    isMobile: true,
  })
  const storageErrors = []
  storagePage.on('pageerror', (e) => storageErrors.push(String(e)))
  await storagePage.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage blocked', 'SecurityError')
      },
    })
  })
  await storagePage.goto(url.href)
  await storagePage.waitForSelector('#loading', {
    state: 'detached',
    timeout: 60000,
  })
  await storagePage.locator('#options').tap()
  await storagePage.locator('#quality').selectOption({ index: 0 })
  await storagePage.locator('#resume').tap()
  assert.equal(await storagePage.locator('#quality').inputValue(), 'Низкая')
  assert.ok(
    await storagePage
      .locator('#game')
      .evaluate((el) => el.width > 0 && el.height > 0),
  )
  assert.deepEqual(storageErrors, [])
  await storagePage.close()
  console.log('PASS launch and settings without persistent storage')
} finally {
  await browser.close()
}
