import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

// Drive production entry point with real mobile taps, camera gestures and keyboard input.
// Only animation frames are deterministic; skip interim GPU work for speed.
// Do not modify inventory, renderer state, game rules, coordinates or damage.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--no-sandbox',
  ],
})
const base = new URL(
  process.env.QASR_URL || 'http://127.0.0.1:4173/Countertops/',
)
const page = await browser.newPage({
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
  viewport: { width: 844, height: 390 },
})
page.setDefaultTimeout(15000)
const errors = [],
  external = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('crash', () => errors.push('Page crashed'))
page.on('request', (r) => {
  const u = new URL(r.url())
  if (['http:', 'https:'].includes(u.protocol) && u.origin !== base.origin)
    external.push(u.origin)
})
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
  window.cancelAnimationFrame = (id) => cancelled.add(id)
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
        const batch = queue
        queue = []
        for (const [id, fn] of batch) if (!cancelled.delete(id)) fn(clock)
      }
    } finally {
      window.testSkipRaster = false
    }
  }
})
const $ = (s) => page.locator(s),
  tap = (s) => $(s).tap()
const session = await page.context().newCDPSession(page)
const tick = (n = 1, fast = true) =>
  page.evaluate(([v, f]) => window.testTick(v, f), [n, fast])
const go = async (mode, t = 'ct') => {
  const u = new URL(base)
  u.searchParams.set('mode', mode)
  u.searchParams.set('team', t)
  await page.goto(u.href)
  await $('#loading').waitFor({ state: 'detached', timeout: 90000 })
  await tick(1, false)
}
const open = async (free) => {
  await tap(free ? '#free-armory' : '#buy-button')
  await tap('#shop-cat-grenades')
  const cost = await $('#buy-money').textContent()
  assert.match(cost, free ? /БЕЗ ОПЛАТЫ/ : /^\$/)
}
const buy = async (free, id) => {
  await open(free)
  const sel = '#armory-grid [data-buy="' + id + '"]'
  assert.ok(await $(sel).isEnabled(), id + ' must be available')
  await tap(sel)
  await tick(2)
  assert.ok(!(await $('#qasr-buy').isVisible()), id + ' closes shop')
}
const heldIds = () =>
  $('#utility-list button[data-utility]').evaluateAll((bs) =>
    bs.map((b) => b.dataset.utility),
  )
const belt = async () => {
  if (!(await $('#utility-belt').isVisible())) return []
  if (!(await $('#utility-list').isVisible())) await tap('#utility-select')
  const ids = await $('#utility-list button[data-utility]').evaluateAll((bs) =>
    bs.map((b) => b.dataset.utility),
  )
  if (await $('#utility-list').isVisible()) await tap('#utility-select')
  return ids
}
const select = async (id) => {
  if (!(await $('#utility-list').isVisible())) await tap('#utility-select')
  await tap('#utility-list [data-utility="' + id + '"]')
}
const flashOpacity = () =>
  $('#utility-flash').evaluate((el) => Number(getComputedStyle(el).opacity))
const shot = async (label) => {
  if (process.env.CAPTURES) {
    await mkdir(process.env.CAPTURES, { recursive: true })
    await tick(1, false)
    await page.screenshot({
      path: process.env.CAPTURES + '/utility-' + label + '.png',
    })
  }
}
// A standard virtual touch-look gesture, used for repeatable close-screen effects.
const aimDown = async () => {
  for (let i = 0; i < 3; i++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: 450, y: 88, id: 6 }],
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: 450, y: 300, id: 6 }],
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    await tick(1)
  }
  await page.waitForTimeout(100)
}

try {
  await go('training', 'ct')
  assert.ok(!(await $('#utility-belt').isVisible()))
  await buy(true, 'flash')
  await buy(true, 'fake-flash')
  await buy(true, 'smoke')
  assert.deepEqual(await belt(), ['flash', 'smoke', 'fake-flash'])
  await open(true)
  assert.ok(await $('#buy-flash').isDisabled())
  assert.ok(await $('#buy-smoke').isDisabled())
  assert.equal(await $('#buy-molotov').count(), 0)
  assert.ok(await $('#buy-incendiary').isEnabled())
  await tap('#buy-close')
  await tick()
  // Fake flash and real flash use the same camera pose; the former never overlays.
  await select('fake-flash')
  await aimDown()
  assert.match(await $('#utility-name').innerText(), /Фейк флеш/)
  await page.keyboard.press('g')
  await tick(1)
  assert.deepEqual(await heldIds(), ['flash', 'smoke'])
  for (let i = 0; i < 12; i++) {
    await tick(3)
    assert.equal(await flashOpacity(), 0)
  }
  assert.match(await $('#utility-name').innerText(), /Флешка/)
  await page.keyboard.press('g')
  await tick(1)
  assert.deepEqual(await heldIds(), ['smoke'])
  let max = 0,
    flashed = false
  for (let i = 0; i < 10; i++) {
    await tick(2)
    max = Math.max(max, await flashOpacity())
    if (max > 0.1 && !flashed) {
      flashed = true
      await shot('real-flash-overlay')
    }
  }
  console.log('training flash max', max)
  assert.ok(
    max > 0.1 && max <= 0.63,
    'real UI throw must generate bounded flash',
  )
  await tick(36)
  assert.equal(await flashOpacity(), 0, 'flash must expire')
  assert.match(await $('#utility-name').innerText(), /Смоук/)
  await page.keyboard.press('g')
  await tick(1)
  assert.deepEqual(await heldIds(), [])
  await tick(9)
  await tick(1, false)
  await shot('smoke-active')
  await page.keyboard.press('t')
  await tick(2)
  assert.deepEqual(await heldIds(), [])
  assert.equal(await flashOpacity(), 0)
  console.log(
    'PASS production training belt: exact consumption, inert fake, real flash overlay and expiry, smoke thrown, reset cleans inventory/effects.',
  )
  await go('tdm', 't')
  await open(true)
  assert.ok(await $('#buy-molotov').isEnabled())
  assert.equal(await $('#buy-incendiary').count(), 0)
  await tap('#buy-close')
  await tick()
  await buy(true, 'fake-flash')
  const r = await $('#utility-throw').boundingBox()
  const touchPoints = [{ x: r.x + r.width / 2, y: r.y + r.height / 2, id: 3 }]
  await tick(4)
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints,
  })
  await tick(3)
  assert.equal(
    await $('#game').getAttribute('data-weapon-id'),
    'carry-fake-flash',
  )
  await shot('held')
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchCancel',
    touchPoints: [],
  })
  await tick(3)
  assert.equal(await $('#game').getAttribute('data-weapon-id'), 'ak47')
  assert.ok(await $('#utility-throw').isVisible())
  await tap('#utility-throw')
  await tick(2)
  assert.deepEqual(await belt(), [])
  assert.match(await $('#match-phase').innerText(), /КОМАНДНЫЙ БОЙ/)
  await tick(16)
  assert.equal(await flashOpacity(), 0)
  await open(true)
  assert.ok(await $('#buy-fake-flash').isEnabled())
  await tap('#buy-close')
  await tick()
  console.log(
    'PASS production TDM free armory: team-restricted utility, single-use, no fake effect, restocking.',
  )
  await go('match', 'ct')
  assert.ok(!(await $('#free-armory').isVisible()))
  await buy(false, 'flash')
  assert.equal(await $('#match-money').textContent(), '$1000')
  await buy(false, 'fake-flash')
  assert.equal(await $('#match-money').textContent(), '$950')
  assert.deepEqual(await belt(), ['flash', 'fake-flash'])
  assert.ok(await $('#utility-throw').isDisabled(), 'cannot throw in buy phase')
  await open(false)
  assert.ok(await $('#buy-flash').isDisabled())
  assert.ok(await $('#buy-fake-flash').isDisabled())
  await tap('#buy-close')
  await tick()
  for (let i = 0; i < 55 && (await $('#utility-throw').isDisabled()); i++)
    await tick(4)
  assert.ok(await $('#utility-throw').isEnabled(), 'live round enables throw')
  assert.ok(await $('#buy-button').isDisabled())
  await select('fake-flash')
  await tap('#utility-throw')
  await tick(1)
  assert.deepEqual(await belt(), ['flash'])
  assert.equal(
    await $('#match-money').textContent(),
    '$950',
    'use does not debit balance again',
  )
  assert.equal(await flashOpacity(), 0)
  await page.keyboard.press('t')
  await tick(2)
  assert.deepEqual(await belt(), [])
  assert.equal(await $('#match-money').textContent(), '$1200')
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  console.log(
    'PASS production classic: round dollars, duplicate protection, buy phase restrictions, consuming in live play, round reset; 0 JS errors and remote requests.',
  )
} catch (error) {
  console.error(
    'UI state',
    await page
      .evaluate(() => ({
        expanded: document
          .getElementById('utility-select')
          ?.getAttribute('aria-expanded'),
        utilityListHidden: document.getElementById('utility-list')?.hidden,
        utilityListDisplay: getComputedStyle(
          document.getElementById('utility-list'),
        ).display,
        toast: document.getElementById('toast')?.textContent,
        paused: document.body.classList.contains('qasr-paused'),
        dialogOpen: document.querySelector('dialog[open]')?.id,
      }))
      .catch(() => ({})),
  )
  if (process.env.CAPTURES) {
    await mkdir(process.env.CAPTURES, { recursive: true })
    await page
      .screenshot({ path: process.env.CAPTURES + '/utility-failure.png' })
      .catch(() => {})
  }
  throw error
} finally {
  await browser.close()
}
