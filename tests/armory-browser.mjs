import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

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
const base = new URL(
  process.env.QASR_URL || 'http://127.0.0.1:4173/Countertops/',
)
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
const home = async (mode, team) => {
  await page.goto(base.href)
  await ready()
  assert.equal(await $('#home-mode-picker').isVisible(), false)
  await tap('#home-play')
  await $('#home-mode-picker').waitFor({ state: 'visible' })
  await tap('#home-' + mode)
  await tap('#home-' + team)
  await tap('#home-confirm-play')
  await tick().catch(() => {})
  await page.waitForURL(
    (u) =>
      u.searchParams.get('mode') === mode &&
      u.searchParams.get('team') === team,
  )
  await ready()
}
const open = async (cat, free = false) => {
  await tap(free ? '#free-armory' : '#buy-button')
  await $('#qasr-buy').waitFor({ state: 'visible' })
  await tap('#shop-cat-' + cat)
  assert.equal(await $('#shop-cat-' + cat).getAttribute('aria-pressed'), 'true')
}
const choose = async (id) => {
  const s = '#armory-grid [data-buy="' + id + '"]'
  assert.ok(await $(s).isEnabled(), id + ' must be available')
  await tap(s)
  await tick(5)
  assert.ok(!(await $('#qasr-buy').isVisible()), id + ' should equip and close')
}
const cap = async (s) => {
  if (process.env.CAPTURES) {
    await mkdir(process.env.CAPTURES, { recursive: true })
    await tick(1, false)
    await page.screenshot({
      path: process.env.CAPTURES + '/armory-' + s + '.png',
    })
  }
}
const holdFire = async () => {
  const box = await $('#fire').boundingBox()
  assert.ok(box)
  const client = await page.context().newCDPSession(page)
  try {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 },
      ],
    })
    await tick(16)
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    await tick()
  } finally {
    await client.detach()
  }
}
const checkFire = async (max) => {
  assert.equal(Number(await read('#rounds')), max)
  await tap('#fire')
  await tick(1)
  assert.equal(Number(await read('#rounds')), max - 1)
  await tap('#reload')
  await tick(35)
  assert.equal(Number(await read('#rounds')), max)
}
try {
  await home('match', 'ct')
  await open('quick')
  assert.equal(await $('#buy-rifle').getAttribute('data-buy'), 'ak47')
  await tap('#shop-cat-rifles')
  assert.ok(await $('#armory-grid [data-buy="ak47"]').isEnabled())
  assert.ok((await $('#armory-grid [data-buy="akr12"]').count()) === 0)
  assert.ok(await $('#armory-grid [data-buy="m4a1"]').isDisabled())
  await choose('famas')
  await cap('ct-famas')
  assert.match(await read('#name'), /FAMAS/)
  assert.match(await read('#match-money'), /200/)
  await selectWeaponSlot(2)
  await tick(5)
  assert.match(await read('#name'), /спецназа/i)
  await cap('ct-knife')
  console.log(
    'PASS CT-only rifle purchase and CT knife on the real classic HUD',
  )
  await home('match', 't')
  await open('quick')
  assert.equal(await $('#buy-rifle').getAttribute('data-buy'), 'ak47')
  await tap('#shop-cat-rifles')
  assert.ok(await $('#armory-grid [data-buy="ak47"]').isEnabled())
  assert.equal(await $('#armory-grid [data-buy="famas"]').count(), 0)
  await choose('galil')
  await cap('t-galil')
  await open('pistols')
  await choose('p250')
  assert.equal(await read('#match-money'), '$0')
  assert.match(await read('#name'), /P250/)
  await selectWeaponSlot(2)
  await tick(5)
  assert.match(await read('#name'), /террористов/i)
  await selectWeaponSlot(1)
  await tick(5)
  for (let i = 0; i < 30 && !/^РАУНД$/.test(await read('#match-phase')); i++)
    await tick(6)
  assert.equal(await read('#match-phase'), 'РАУНД')
  await checkFire(14)
  console.log(
    'PASS T Galil + P250 spend $1200, team knife, mobile shot and reload',
  )
  await home('match', 'ct')
  await open('equipment')
  assert.match(await read('#buy-helmet'), /400/)
  assert.match(await read('#buy-vest'), /600/)
  assert.ok(await $('#buy-kit').isEnabled())
  await choose('helmet')
  assert.equal(await read('#match-money'), '$800')
  await open('equipment')
  await choose('vest')
  assert.equal(await read('#match-money'), '$200')
  assert.equal(await read('#armor'), '100')
  await open('equipment')
  assert.ok(await $('#buy-kit').isDisabled())
  await tap('#buy-close')
  console.log(
    'PASS CT helmet $400 + vest $600 paid exactly $1000; kit blocked on insufficient funds.',
  )
  await home('training', 'ct')
  await tick(5)
  assert.equal(await $('#game').getAttribute('data-weapon-id'), 'ak47')
  await open('pistols', true)
  await choose('usp')
  assert.match(await read('#name'), /USP.*S$/)
  await tap('#alt')
  await tick(3)
  assert.match(await read('#name'), /USP.*S$/)
  await cap('usp-release')
  await tick(10)
  assert.equal(await read('#name'), 'USP')
  await tap('#alt')
  await tick(14)
  assert.match(await read('#name'), /USP.*S$/)
  assert.equal(await read('#rounds'), '12')
  console.log('PASS USP silencer toggles both ways at the hand-off')
  await open('snipers', true)
  await cap('snipers')
  await choose('scout')
  await tap('#alt')
  await tick()
  assert.ok(await $('#scope-overlay').isVisible())
  await cap('scout-scope')
  await tap('#alt')
  await tick()
  assert.ok(!(await $('#scope-overlay').isVisible()))
  await checkFire(8)
  await holdFire()
  assert.equal(
    Number(await read('#rounds')),
    7,
    'held bolt trigger must not repeat',
  )
  await open('snipers', true)
  await choose('g3sg1')
  await holdFire()
  assert.ok(
    Number(await read('#rounds')) < 13,
    'automatic sniper should keep firing while held',
  )
  await open('pistols', true)
  await choose('dualies')
  await cap('dual-pistols')
  await checkFire(24)
  await holdFire()
  assert.ok(
    Number(await read('#rounds')) < 22,
    'dual pistols alternate while held',
  )
  await tap('#reload')
  await tick(28)
  assert.equal(Number(await read('#rounds')), 24)
  await open('shotguns', true)
  const pricesAndNames = await $('#armory-grid [data-buy]').evaluateAll((xs) =>
    xs.map((x) => x.dataset.buy),
  )
  assert.deepEqual(pricesAndNames, ['sawedoff', 'nova', 'xm1014', 'spas'])
  await choose('spas')
  await cap('spas')
  await checkFire(7)
  await open('machineguns', true)
  await choose('m249')
  await cap('m249')
  assert.match(await read('#name'), /M249/)
  await checkFire(64)
  await open('smgs', true)
  await choose('mp7')
  await checkFire(28)
  await open('grenades', true)
  assert.equal(await $('#buy-molotov').count(), 0)
  assert.ok(await $('#buy-incendiary').isEnabled())
  await choose('fake-flash')
  assert.match(await read('#utility-name'), /Фейк.?флеш/i)
  await tap('#utility-throw')
  await tick(15)
  assert.ok(
    !(await $('#utility-belt').isVisible()),
    'throw consumes the fake without leaving a stale slot',
  )
  await open('grenades', true)
  await choose('smoke')
  await tap('#utility-throw')
  await tick(18)
  await cap('smoke')
  assert.ok(!(await $('#utility-belt').isVisible()))
  for (const [weapon, expected] of [
    ['dualies', 'dualies'],
    ['akr12', 'ak47'],
  ]) {
    const link = new URL(base)
    link.searchParams.set('mode', 'training')
    link.searchParams.set('team', 'ct')
    link.searchParams.set('weapon', weapon)
    await page.goto(link.href)
    await ready()
    await tick(5)
    assert.equal(await $('#game').getAttribute('data-weapon-id'), expected)
    assert.equal(
      Number(await read('#rounds')),
      expected === 'dualies' ? 24 : 30,
    )
  }
  console.log('PASS direct training link and invalid-team fallback')
  assert.deepEqual(errors, [])
  console.log(
    'PASS free mobile armory: scope, dual pistols, SPAS, M249 and MP7 equip, fire and reload; no page errors.',
  )
} catch (e) {
  console.error(
    'UI state:',
    page.url(),
    errors,
    (await $('body').innerText()).slice(0, 2000),
  )
  throw e
} finally {
  await browser.close()
}

async function selectWeaponSlot(slot) {
  await tap('#weapon-select')
  await tap('#weapon-wheel [data-slot="' + slot + '"]')
}
