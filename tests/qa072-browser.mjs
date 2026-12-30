import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { utilityById } from '../src/utility-catalog.ts'
import { WEAPONS } from '../src/weapon-catalog.ts'

// Real production page, ordinary browser keyboard and CDP touch contacts.
// Deterministic time makes gameplay checks reproducible; hold timers use actual
// browser time. No wheel/game state, item stock, or renderer state is injected.
const base = new URL(
  process.env.QASR_URL || 'http://127.0.0.1:4173/Countertops/',
)
const output = process.env.CAPTURES || '/tmp/ct072-wheel-qa'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/tmp/chromium',
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--no-sandbox',
  ],
})
await mkdir(output, { recursive: true })
const errors = [],
  external = [],
  glbs = new Map(),
  captures = [],
  notes = []
let page,
  session,
  idSerial = 0
async function makePage(touchEnabled = true, width = 844, height = 390) {
  const p = await browser.newPage({
    isMobile: touchEnabled,
    hasTouch: touchEnabled,
    deviceScaleFactor: 1,
    viewport: { width, height },
  })
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('crash', () => errors.push('Page crashed'))
  p.on('request', (r) => {
    const u = new URL(r.url())
    if (['http:', 'https:'].includes(u.protocol) && u.origin !== base.origin)
      external.push(u.href)
  })
  p.on('response', (r) => {
    const u = new URL(r.url())
    if (/\/third-party\/weapons\/.*\.glb$/i.test(u.pathname))
      glbs.set(u.pathname, r.status())
  })
  await p.addInitScript(() => {
    localStorage.setItem('ct.quality', 'Низкая')
    localStorage.setItem(
      'ct.touch',
      matchMedia('(pointer:coarse)').matches ? 'true' : 'false',
    )
    let time,
      queue = [],
      id = 0
    const cancelled = new Set()
    window.requestAnimationFrame = (fn) => {
      queue.push([++id, fn])
      return id
    }
    window.cancelAnimationFrame = (id) => cancelled.add(id)
    for (const name of [
      'drawElements',
      'drawArrays',
      'drawElementsInstanced',
      'drawArraysInstanced',
    ]) {
      const native = WebGL2RenderingContext.prototype[name]
      WebGL2RenderingContext.prototype[name] = function (...args) {
        if (!window.qaSkipRaster) return native.apply(this, args)
      }
    }
    window.qaTick = (n, fast) => {
      time ??= performance.now()
      window.qaSkipRaster = fast
      try {
        for (let i = 0; i < n; i++) {
          time += 150
          const set = queue
          queue = []
          for (const [id, fn] of set) if (!cancelled.delete(id)) fn(time)
        }
      } finally {
        window.qaSkipRaster = false
      }
    }
    window.wheelEvents = []
    for (const type of [
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'lostpointercapture',
      'blur',
      'visibilitychange',
    ]) {
      document.addEventListener(
        type,
        (e) => {
          if (
            type !== 'pointermove' ||
            e.target?.id === 'weapon-select' ||
            e.target?.id === 'utility-select' ||
            e.target?.id === 'stick'
          ) {
            window.wheelEvents.push({
              type,
              element:
                e.target?.closest?.('#weapon-select,#utility-select,#stick')
                  ?.id ||
                e.target?.id ||
                '',
              pointerId: e.pointerId,
              x: e.clientX,
              y: e.clientY,
            })
            if (window.wheelEvents.length > 240) window.wheelEvents.shift()
          }
        },
        true,
      )
    }
  })
  return p
}
const $ = (s) => page.locator(s),
  text = (s) => $(s).textContent()
const tick = (n = 1, fast = true) =>
  page.evaluate(([n, f]) => window.qaTick(n, f), [n, fast])
const freshId = () => ++idSerial
const center = async (selector) => {
  const b = await $(selector).boundingBox()
  assert.ok(
    b && b.width > 1 && b.height > 1,
    selector + ' has real visible hit area',
  )
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
const touch = (type, touchPoints = []) =>
  session.send('Input.dispatchTouchEvent', { type, touchPoints })
const tap = async (selector) => {
  const pt = { ...(await center(selector)), id: freshId() }
  await touch('touchStart', [pt])
  await touch('touchEnd', [])
}
const wait = async (selector, visible = true) =>
  $(selector).waitFor({
    state: visible ? 'visible' : 'hidden',
    timeout: selector === '#loading' ? 90000 : 12000,
  })
const shot = async (n) => {
  await tick(1, false)
  const path = output + '/' + n + '.png'
  await page.screenshot({ path })
  captures.push({ name: n, path })
  console.log('captured', n)
}
const WEAPON = {
  trigger: '#weapon-select',
  wheel: '#weapon-wheel',
  item: '[data-slot]',
  key: 'slot',
}
const UTILITY = {
  trigger: '#utility-select',
  wheel: '#utility-list',
  item: '[data-utility]',
  key: 'utility',
}
const option = (spec, id) =>
  spec.wheel + ' ' + spec.item.replace(']', '="' + id + '"]')
async function isExpanded(spec, value) {
  await wait(spec.wheel, value)
  assert.equal(
    await $(spec.trigger).getAttribute('aria-expanded'),
    String(value),
    spec.trigger + ' expanded matches visible wheel',
  )
}
async function options(spec) {
  return $(spec.wheel + ' ' + spec.item).evaluateAll(
    (bs, key) =>
      bs.map((b) => ({
        id: b.dataset[key],
        disabled: b.disabled || b.getAttribute('aria-disabled') === 'true',
        selected: b.getAttribute('aria-pressed') === 'true',
        text: b.textContent,
      })),
    spec.key,
  )
}
async function visibleWheelFits(spec) {
  const v = page.viewportSize()
  const b = await $(spec.wheel).boundingBox()
  assert.ok(
    b &&
      b.width > 40 &&
      b.height > 40 &&
      b.x >= -1 &&
      b.y >= -1 &&
      b.x + b.width <= v.width + 1 &&
      b.y + b.height <= v.height + 1,
    spec.wheel + ' fits viewport ' + JSON.stringify(b),
  )
  for (const item of await options(spec)) {
    const o = await $(option(spec, item.id)).boundingBox()
    assert.ok(
      o &&
        o.width >= 20 &&
        o.height >= 20 &&
        o.x >= -1 &&
        o.y >= -1 &&
        o.x + o.width <= v.width + 1 &&
        o.y + o.height <= v.height + 1,
      'wheel option fits ' + item.id,
    )
  }
}
async function hold(spec, other = []) {
  const pt = { ...(await center(spec.trigger)), id: freshId() }
  await touch('touchStart', [...other, pt])
  await page.waitForTimeout(240)
  await isExpanded(spec, true)
  const state = await $(spec.wheel).getAttribute('data-state')
  if (state !== null) assert.equal(state, 'held')
  return pt
}
async function dragTo(spec, pt, id, other = []) {
  const hit = await center(option(spec, id))
  await touch('touchMove', [...other, { ...hit, id: pt.id }])
  await page.waitForTimeout(40)
  return { ...hit, id: pt.id }
}
async function heldSelect(spec, id, cap = null) {
  const pt = await hold(spec)
  await visibleWheelFits(spec)
  await dragTo(spec, pt, id)
  if (cap) await shot(cap)
  await touch('touchEnd', [])
  await isExpanded(spec, false)
  await tick(6)
}
async function earlyDragSelect(spec, id) {
  const pt = { ...(await center(spec.trigger)), id: freshId() }
  await touch('touchStart', [pt])
  // A real short motion before the stationary hold threshold opens early.
  const x = pt.x > page.viewportSize().width * 0.5 ? pt.x - 34 : pt.x + 34
  const y = pt.y
  await touch('touchMove', [{ x, y, id: pt.id }])
  await isExpanded(spec, true)
  await dragTo(spec, pt, id)
  await touch('touchEnd', [])
  await isExpanded(spec, false)
  await tick(6)
}
async function latched(spec) {
  await tap(spec.trigger)
  await isExpanded(spec, true)
  const state = await $(spec.wheel).getAttribute('data-state')
  if (state !== null) assert.equal(state, 'latched')
}
async function tapSelect(spec, id, cap = null) {
  await latched(spec)
  await visibleWheelFits(spec)
  if (cap) await shot(cap)
  await tap(option(spec, id))
  await isExpanded(spec, false)
  await tick(6)
}
const selectedAsset = () =>
  $('#game').evaluate((c) => ({
    id: c.dataset.weaponId,
    art: c.dataset.weaponArt,
  }))
async function awaitAsset(id) {
  for (let n = 0; n < 45; n++) {
    await page.waitForTimeout(85)
    await tick(1)
    const s = await selectedAsset()
    if (s.id === id && s.art === 'downloaded') break
  }
  assert.deepEqual(await selectedAsset(), { id, art: 'downloaded' })
  assert.ok(
    [...glbs].some(
      ([path, status]) =>
        path.endsWith('/' + id + '.glb') && [200, 304].includes(status),
    ),
    id + ' fetched real local GLB',
  )
}
const sameSelected = async (spec) =>
  spec === WEAPON ? selectedAsset() : text('#utility-name')
async function expectNoChange(spec, previous, label) {
  await isExpanded(spec, false)
  await tick(4)
  assert.deepEqual(
    await sameSelected(spec),
    previous,
    label + ' must not commit a new choice',
  )
}
async function checkCancel(spec, optionId) {
  let initial = await sameSelected(spec)
  const quick = { ...(await center(spec.trigger)), id: freshId() }
  await touch('touchStart', [quick])
  await touch('touchCancel', [])
  await page.waitForTimeout(240)
  await expectNoChange(spec, initial, 'cancel before hold threshold')
  // Stationary long press and moving back into the deadzone both cancel.
  let previous = await sameSelected(spec),
    pt = await hold(spec)
  await touch('touchEnd', [])
  await expectNoChange(spec, previous, 'stationary hold')
  pt = await hold(spec)
  await dragTo(spec, pt, optionId)
  const dead = await center(spec.wheel + ' .wheel-center')
  await touch('touchMove', [{ ...dead, id: pt.id }])
  await touch('touchEnd', [])
  await expectNoChange(spec, previous, 'center deadzone')
  pt = await hold(spec)
  await dragTo(spec, pt, optionId)
  await touch('touchCancel', [])
  await expectNoChange(spec, previous, 'touchcancel')
  // Browser lost-capture transition should cancel only this input contact.
  pt = await hold(spec)
  const lostCaptureTarget = await center(option(spec, optionId))
  const released = await page.evaluate((id) => {
    const node = document.getElementById(id)
    const recent = [...window.wheelEvents]
      .reverse()
      .find((e) => e.type === 'pointerdown' && e.element === id)
    if (!recent || !node.hasPointerCapture(recent.pointerId)) return false
    node.releasePointerCapture(recent.pointerId)
    return true
  }, spec.trigger.slice(1))
  assert.ok(released, 'wheel trigger captured pointer before loss')
  await touch('touchMove', [{ ...lostCaptureTarget, id: pt.id }])
  await touch('touchEnd', [])
  await expectNoChange(spec, previous, 'lostpointercapture')
  // Background event emulation tests the actual production blur handler.
  pt = await hold(spec)
  await dragTo(spec, pt, optionId)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await touch('touchEnd', [])
  await expectNoChange(spec, previous, 'window blur')
  // Real mobile viewport rotation while pointer is still held.
  pt = await hold(spec)
  await dragTo(spec, pt, optionId)
  const size = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(150)
  await tick(1)
  await isExpanded(spec, false)
  await touch('touchEnd', []).catch(() => {})
  await page.setViewportSize(size)
  await page.waitForTimeout(150)
  await tick(4)
  await expectNoChange(spec, previous, 'rotate and restore')
  // Native pause menu dismisses a latched wheel without action.
  await latched(spec)
  await tap('#options')
  await wait('#menu', true)
  await isExpanded(spec, false)
  await tap('#resume')
  await wait('#menu', false)
  await tick(2)
  await expectNoChange(spec, previous, 'game settings pause')
}
async function simultaneous(spec, target, expected) {
  const stick = await center('#stick'),
    held = { x: stick.x, y: stick.y - 18, id: freshId() }
  await touch('touchStart', [held])
  await tick(2)
  const transform = () => $('#stick div').evaluate((el) => el.style.transform)
  assert.match(await transform(), /translate/, 'movement active')
  const pt = await hold(spec, [held])
  await dragTo(spec, pt, target, [held])
  await tick(2)
  assert.match(
    await transform(),
    /translate/,
    'opening and dragging chooser does not stop joystick',
  )
  // Chromium CDP releases all points with an empty touchEnd; verify the
  // independent controls coexist until this simultaneous physical release.
  await shot('simultaneous-' + spec.key)
  await touch('touchEnd', [])
  await wait(spec.wheel, false)
  await tick(6)
  assert.equal(await transform(), '', 'no stuck joystick after fingers release')
  if (spec === WEAPON) await awaitAsset(expected)
  else
    assert.match(
      await text('#utility-name'),
      new RegExp(utilityById(expected).name, 'i'),
    )
}
async function openHomeTraining(team) {
  await page.goto(base.href, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await wait('#loading', false)
  await tick(1, false)
  await tap('#home-play')
  await wait('#home-mode-picker', true)
  await tap('#home-training')
  await tap('#home-' + team)
  await tap('#home-confirm-play')
  await tick(1).catch(() => {})
  await page.waitForURL(
    (u) =>
      u.searchParams.get('mode') === 'training' &&
      u.searchParams.get('team') === team,
    { waitUntil: 'domcontentloaded', timeout: 90000 },
  )
  await wait('#loading', false)
  await tick(6)
}
async function enter(mode, team) {
  const u = new URL(base)
  u.searchParams.set('mode', mode)
  u.searchParams.set('team', team)
  await page.goto(u.href, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await wait('#loading', false)
  await tick(6)
}
async function buy(category, id, free = true) {
  await tap(free ? '#free-armory' : '#buy-button')
  await wait('#qasr-buy', true)
  // Playwright scrolls the actual public category/card into view when needed,
  // then the same CDP touchscreen performs the tap.
  await $('#shop-cat-' + category).scrollIntoViewIfNeeded()
  await tap('#shop-cat-' + category)
  const item = '#armory-grid [data-buy="' + id + '"]'
  assert.ok(await $(item).isEnabled(), id + ' offered in the armory')
  await $(item).scrollIntoViewIfNeeded()
  await tap(item)
  await wait('#qasr-buy', false)
  await tick(6)
}
async function stock(spec) {
  await latched(spec)
  const s = (await options(spec)).map((x) => [
    x.id,
    x.text.match(/(?:×|x|x\s)\s*(\d+)/i)?.[1] ?? '1',
    x.disabled,
  ])
  await tap(spec.wheel + ' .wheel-center')
  await isExpanded(spec, false)
  return s
}
async function mobile() {
  if (process.env.QA072_DIRECT === '1') await enter('training', 'ct')
  else await openHomeTraining('ct')
  const grenadesFirst = process.env.QA072_GRENADE_FIRST === '1'
  if (!grenadesFirst) {
    let primary = 'm4'
    if (process.env.QA072_RESUME === '1') {
      // Repeated verification may skip expensive asset switches already
      // observed in this exact build, but still verifies both remaining
      // contact-cancellation and multi-touch scenarios.
      await awaitAsset(primary)
      await tapSelect(WEAPON, '1')
      await awaitAsset('usp')
    } else {
      primary = 'm4a1'
      await buy('rifles', 'm4a1')
      await buy('pistols', 'p250')
      await awaitAsset('p250')
      await heldSelect(WEAPON, '0', 'weapon-wheel-held')
      await awaitAsset('m4a1')
      await tapSelect(WEAPON, '2', 'weapon-wheel-latched')
      await awaitAsset('knife-ct')
      await earlyDragSelect(WEAPON, '1')
      await awaitAsset('p250')
      assert.match(await text('#name'), /P250/)
    }
    await checkCancel(WEAPON, '0')
    await simultaneous(WEAPON, '0', primary)
    await page.setViewportSize({ width: 568, height: 320 })
    await tick(2)
    await tapSelect(WEAPON, '2', 'weapon-wheel-568')
    await awaitAsset('knife-ct')
  } else {
    await page.setViewportSize({ width: 568, height: 320 })
    await tick(2)
  }
  // All allowed CT grenade tokens are bought through the free armory,
  // then selected without consumption through the new circular picker.
  const ct = ['flash', 'he', 'smoke', 'incendiary', 'fake-flash']
  for (const id of ct) await buy('grenades', id)
  const initial = await stock(UTILITY)
  assert.deepEqual(new Set(initial.map((x) => x[0])), new Set(ct))
  // Opening one chooser closes the other; no layered modal can eat later input.
  await latched(WEAPON)
  await tap(UTILITY.trigger)
  await isExpanded(WEAPON, false)
  await isExpanded(UTILITY, true)
  await tap(UTILITY.wheel + ' .wheel-center')
  await isExpanded(UTILITY, false)
  if (process.env.QA072_ORPHAN === '1') {
    // Reproduce WebKit's opening compatibility click on a newly visible
    // wheel sector. An orphan click must not act as a user's second tap.
    const before = await text('#utility-name')
    await latched(UTILITY)
    await $(option(UTILITY, 'fake-flash')).evaluate((el) =>
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })),
    )
    await isExpanded(UTILITY, true)
    assert.equal(
      await text('#utility-name'),
      before,
      'orphan opening click ignored',
    )
    await tap(option(UTILITY, 'fake-flash'))
    await isExpanded(UTILITY, false)
    await tick(1)
    assert.match(await text('#utility-name'), /Фейк флеш/)
    assert.deepEqual(await stock(UTILITY), initial)
    console.log(
      'PASS opening compatibility click cannot accidentally select/consume utility',
    )
  }
  for (const [i, id] of ct.entries()) {
    if (i === 1) await tapSelect(UTILITY, id, 'grenade-wheel-568')
    else if (i === 2) await earlyDragSelect(UTILITY, id)
    else await heldSelect(UTILITY, id, i === 0 ? 'grenade-wheel-held' : null)
    assert.match(
      await text('#utility-name'),
      new RegExp(utilityById(id).name, 'i'),
    )
    if (process.env.QA072_QUICK !== '1')
      assert.deepEqual(
        await stock(UTILITY),
        initial,
        'merely changing grenade does not consume stock',
      )
  }
  if (process.env.QA072_QUICK === '1') {
    // Retest cross-browser opening click without replaying the long matrix.
    await heldSelect(UTILITY, 'smoke')
    assert.deepEqual(
      await stock(UTILITY),
      initial,
      'no grenade consumed by any of the five selection paths',
    )
  } else {
    await checkCancel(UTILITY, 'flash')
    assert.deepEqual(
      await stock(UTILITY),
      initial,
      'no grenade consumed during cancel checks',
    )
    await simultaneous(UTILITY, 'smoke', 'smoke')
    assert.deepEqual(await stock(UTILITY), initial)
  }
  // Deliberate, separate throw consumes exactly the selected item.
  await tap('#utility-throw')
  await tick(20)
  const remaining = await stock(UTILITY)
  assert.deepEqual(
    new Set(remaining.map((x) => x[0])),
    new Set(ct.filter((x) => x !== 'smoke')),
  )
  if (grenadesFirst && process.env.QA072_QUICK !== '1') {
    await tapSelect(WEAPON, '1')
    await awaitAsset('usp')
    await checkCancel(WEAPON, '0')
    await simultaneous(WEAPON, '0', 'm4')
    await tapSelect(WEAPON, '2', 'weapon-wheel-568')
    await awaitAsset('knife-ct')
  }
  await enter('training', 't')
  await buy('grenades', 'molotov')
  await buy('grenades', 'fake-flash')
  await heldSelect(UTILITY, 'molotov')
  assert.match(await text('#utility-name'), /Молотов/)
  await tapSelect(UTILITY, 'fake-flash')
  assert.match(await text('#utility-name'), /Фейк флеш/)
  const t = await stock(UTILITY)
  assert.deepEqual(
    new Set(t.map((x) => x[0])),
    new Set(['molotov', 'fake-flash']),
  )
  if (process.env.QA072_QUICK === '1') {
    console.log(
      'PASS 6 actual grenade types via touch radial, selection does not consume, separate smoke throw consumes exactly once',
    )
    return
  }
  console.log(
    'PASS mobile 3 weapon slots, 6 grenade types, touch hold/drag/release/tap, deadzone/cancel/blur/rotation and independent joystick.',
  )
  await enter('match', 'ct')
  await awaitAsset('usp')
  const old = await selectedAsset()
  await latched(WEAPON)
  const unavailable = (await options(WEAPON)).find((x) => x.id === '0')
  assert.ok(
    unavailable?.disabled,
    'unowned primary unavailable in classic match',
  )
  // Disabled native buttons may not fire a click, but hold+drag cannot commit.
  await tap(WEAPON.wheel + ' .wheel-center')
  await isExpanded(WEAPON, false)
  const pt = await hold(WEAPON)
  await dragTo(WEAPON, pt, '0')
  await touch('touchEnd', [])
  await expectNoChange(WEAPON, old, 'unowned primary')
  await buy('rifles', 'famas', false)
  await heldSelect(WEAPON, '0')
  await awaitAsset('famas')
  console.log('PASS classic unavailable slot and purchase unlock')
}
async function retryModels() {
  await page.setViewportSize({ width: 844, height: 390 })
  await enter('training', 'ct')
  for (const [id, category, kind] of [
    ['m4a1', 'rifles', '503'],
    ['awp', 'snipers', 'abort'],
  ]) {
    let attempts = 0
    const pattern = new RegExp('/third-party/weapons/' + id + '\\.glb(?:\\?|$)')
    const handler = async (route) => {
      attempts++
      if (attempts === 1) {
        if (kind === '503')
          return route.fulfill({
            status: 503,
            body: 'Transient browser QA condition',
          })
        return route.abort('failed')
      }
      return route.continue()
    }
    await page.route(pattern, handler)
    try {
      await buy(category, id)
      // No intervening weapon choice: downloaded state must recover on its
      // own after a deliberately transient same-origin network error.
      await awaitAsset(id)
      assert.ok(attempts >= 2, id + ' loader retried ' + kind)
      await shot('recovered-' + id)
      console.log('PASS ' + kind + ' automatic local asset retry', id, attempts)
    } finally {
      await page.unroute(pattern, handler)
    }
  }
}
async function artCards() {
  const categories = [
    'pistols',
    'smgs',
    'rifles',
    'snipers',
    'shotguns',
    'machineguns',
    'knives',
    'grenades',
  ]
  const allIds = new Set()
  for (const [team, width, height] of [
    ['ct', 844, 390],
    ['t', 568, 320],
  ]) {
    await page.setViewportSize({ width, height })
    await enter('match', team)
    await tap('#buy-button')
    await wait('#qasr-buy', true)
    for (const category of categories) {
      const tab = '#shop-cat-' + category
      await $(tab).scrollIntoViewIfNeeded()
      await tap(tab)
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll('#armory-grid [data-buy]')].every(
            (card) => {
              const img = card.querySelector('.armory-card-art img')
              return (
                img &&
                img.complete &&
                img.naturalWidth === 256 &&
                img.naturalHeight === 128 &&
                !img.parentElement.hidden
              )
            },
          ),
        {},
        { timeout: 10000 },
      )
      const cards = await $('#armory-grid [data-buy]').evaluateAll((cs) =>
        cs.map((c) => ({
          id: c.dataset.buy,
          price: c.querySelector('.armory-price').textContent,
          disabled: c.disabled,
        })),
      )
      assert.ok(cards.length > 0, team + ' ' + category + ' rendered')
      for (const entry of cards) {
        allIds.add(entry.id)
        const def =
          WEAPONS.find((w) => w.id === entry.id) || utilityById(entry.id)
        assert.ok(def, entry.id + ' catalog visible')
        if (category === 'knives')
          assert.ok(
            entry.disabled && /ШТАТНЫЙ/i.test(entry.price),
            'knife remains standard/read-only',
          )
        else
          assert.equal(
            Number(entry.price.replace(/[^0-9]/g, '')),
            def.price,
            'actual purchasing price retained for ' + entry.id,
          )
      }
      const fit = await page.evaluate(() => {
        const g = document.getElementById('armory-grid'),
          d = document.getElementById('qasr-buy'),
          r = d.getBoundingClientRect()
        return (
          g.scrollWidth <= g.clientWidth + 2 &&
          r.left >= -1 &&
          r.top >= -1 &&
          r.right <= innerWidth + 1 &&
          r.bottom <= innerHeight + 1
        )
      })
      assert.ok(
        fit,
        team + ' ' + category + ' armory fits ' + width + '×' + height,
      )
      if (
        category === 'pistols' ||
        category === 'rifles' ||
        category === 'grenades'
      )
        await shot('armory-' + team + '-' + category)
    }
    await page.setViewportSize({ width: 320, height: 568 })
    await page.waitForTimeout(100)
    await tick(1)
    if (await $('#qasr-buy').isVisible()) {
      const fit = await page.evaluate(() => {
        const g = document.getElementById('armory-grid'),
          d = document.getElementById('qasr-buy'),
          r = d.getBoundingClientRect()
        return (
          g.scrollWidth <= g.clientWidth + 2 &&
          r.left >= -1 &&
          r.top >= -1 &&
          r.right <= innerWidth + 1 &&
          r.bottom <= innerHeight + 1
        )
      })
      assert.ok(fit, 'armory stays within portrait viewport')
    } else
      notes.push('armory closes intentionally when portrait overlay appears')
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(100)
    await tick(1)
    if (await $('#qasr-buy').isVisible()) await tap('#buy-close')
  }
  assert.equal(
    allIds.size,
    32,
    '26 weapon + 6 grenade original render thumbnails visible in real armory',
  )
  console.log(
    'PASS 32 genuine armory preview images 256×128, correct prices/read-only knives, CT/T sizes and portrait geometry',
  )
}
async function allModels() {
  const planned = WEAPONS.map((w) => ({
    w,
    team: w.team === 't' ? 't' : 'ct',
  })).sort((a, b) => a.team.localeCompare(b.team))
  let currentTeam = null
  for (const { w, team } of planned) {
    if (team !== currentTeam) {
      currentTeam = team
      await enter('training', team)
    }
    if (w.category === 'knives') await heldSelect(WEAPON, '2')
    else await buy(w.category, w.id)
    await awaitAsset(w.id)
    assert.ok((await text('#name')).includes(w.name), w.id + ' actual HUD name')
    console.log('PASS actual GLB via armory', w.id)
  }
  console.log(
    'PASS all 26 downloaded model paths and actual rendered selection',
  )
}
async function desktop() {
  const previous = page
  await session.detach()
  session = null
  page = await makePage(false, 844, 390)
  session = await page.context().newCDPSession(page)
  const u = new URL(base)
  u.searchParams.set('mode', 'training')
  u.searchParams.set('team', 'ct')
  await page.goto(u.href, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await wait('#loading', false)
  await tick(8)
  for (const [key, id] of [
    ['1', 'm4'],
    ['2', 'usp'],
    ['3', 'knife-ct'],
  ]) {
    await page.keyboard.press(key)
    await tick(6)
    await awaitAsset(id)
  }
  // Real desktop mouse clicks, not touchscreen events, open the free armory.
  for (const id of ['flash', 'fake-flash']) {
    await $('#free-armory').click()
    await $('#shop-cat-grenades').click()
    await $('#armory-grid [data-buy="' + id + '"]').click()
    await tick(6)
  }
  const old = await text('#utility-name')
  await page.keyboard.press('4')
  await tick(3)
  const now = await text('#utility-name')
  assert.notEqual(now, old, 'Digit4 cycles grenade')
  await page.keyboard.press('g')
  await tick(20)
  const after = await text('#utility-name')
  assert.notEqual(after, now, 'G consumes selected and advances inventory')
  await previous.close()
  console.log('PASS desktop keys 1,2,3,4/G unchanged')
}
try {
  page = await makePage(true)
  session = await page.context().newCDPSession(page)
  await mobile()
  if (process.env.QA072_RETRY === '1') await retryModels()
  if (process.env.QA072_ART === '1') await artCards()
  if (process.env.QA072_ALL_MODELS === '1') await allModels()
  if (process.env.QA072_QUICK !== '1') await desktop()
  assert.deepEqual(errors, [], 'no uncaught browser errors')
  assert.deepEqual(external, [], 'no external runtime requests')
  console.log(
    'PASS production 0.7.2 radial controls and actual GLB/HUD verification.',
  )
} catch (e) {
  notes.push(e.message)
  console.error(e)
  if (page) await shot('failure').catch(() => {})
  process.exitCode = 1
} finally {
  const pointerEvents = page
    ? await page.evaluate(() => window.wheelEvents).catch(() => [])
    : []
  await writeFile(
    output + '/summary.json',
    JSON.stringify(
      { captures, notes, errors, external, glbs: [...glbs], pointerEvents },
      null,
      2,
    ),
  )
  if (session) await touch('touchCancel', []).catch(() => {})
  await browser.close()
}
