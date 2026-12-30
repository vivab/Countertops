import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { weaponById } from '../src/weapon-catalog.ts'

// Visual QA uses only production mode selection, normal input, and screenshots.
// No changes to the View, hand transforms, character state, or original props.
const base = new URL(
  process.env.QASR_URL || 'http://127.0.0.1:4173/Countertops/',
)
const output = process.env.CAPTURES || '/tmp/ct071-grip-qa'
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
page.setDefaultTimeout(18000)
await mkdir(output, { recursive: true })
const failures = [],
  errors = [],
  external = [],
  loaded = new Map(),
  captures = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('crash', () => errors.push('Chromium crash'))
page.on('request', (r) => {
  const u = new URL(r.url())
  if (['http:', 'https:'].includes(u.protocol) && u.origin !== base.origin)
    external.push(u.href)
  if (/\/third-party\/weapons\//i.test(u.pathname)) loaded.set(u.pathname, 'requested')
})
page.on('response', (r) => {
  const u = new URL(r.url())
  if (/\/third-party\/weapons\/.*\.glb$/i.test(u.pathname))
    loaded.set(u.pathname, r.status())
})
await page.addInitScript(() => {
  localStorage.setItem('ct.quality', 'Средняя')
  localStorage.setItem('ct.touch', 'true')
  let queue = [],
    clock,
    id = 0
  const canceled = new Set()
  window.requestAnimationFrame = (fn) => {
    queue.push([++id, fn])
    return id
  }
  window.cancelAnimationFrame = (id) => canceled.add(id)
  window.qaDraws = 0
  window.qaGL = new Set()
  for (const name of [
    'drawElements',
    'drawArrays',
    'drawElementsInstanced',
    'drawArraysInstanced',
  ]) {
    const native = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...args) {
      if (!window.qaSkip) {
        window.qaGL.add(this)
        window.qaDraws++
        return native.apply(this, args)
      }
    }
  }
  window.gripTick = (n, fast = true, ms = 150) => {
    clock ??= performance.now()
    window.qaSkip = fast
    window.qaDraws = 0
    try {
      for (let i = 0; i < n; i++) {
        clock += ms
        const work = queue
        queue = []
        for (const [id, fn] of work) if (!canceled.delete(id)) fn(clock)
      }
    } finally {
      window.qaSkip = false
    }
    return window.qaDraws
  }
})
const $ = (s) => page.locator(s),
  tap = (s) => $(s).tap(),
  read = (s) => $(s).textContent()
const tick = (n = 1, fast = true, ms = 150) =>
  page.evaluate(([n, f, ms]) => window.gripTick(n, f, ms), [n, fast, ms])
const ready = async () => {
  await $('#loading').waitFor({ state: 'detached', timeout: 90000 })
  await tick(1, false)
}
const selected = () =>
  $('#game').evaluate((el) => ({
    id: el.dataset.weaponId,
    art: el.dataset.weaponArt,
  }))
const shot = async (n) => {
  // Advance exactly one fixed step for the visual capture, so the tested
  // animation phase stays nearly identical to the one selected by the test.
  const draws = await tick(1, false, 17)
  const capture =
    !process.env.QA_GRIP_CAPTURE ||
    n.endsWith('-idle') ||
    process.env.QA_GRIP_CAPTURE.split(',').some((id) => n.startsWith(id + '-'))
  const path = capture ? output + '/' + n + '.png' : null
  if (path) await page.screenshot({ path })
  const glErrors = await page.evaluate(() =>
    [...window.qaGL].map((gl) => gl.getError()),
  )
  assert.ok(draws > 0, 'real draw calls for ' + n)
  assert.ok(
    glErrors.every((x) => x === 0),
    'GL errors ' + n + ': ' + glErrors.join(','),
  )
  const data = {
    name: n,
    path,
    draws,
    glErrors,
    selected: await selected(),
    ammo: await read('#rounds'),
    reloadBar: await $('#bar').evaluate((el) => el.style.width),
  }
  captures.push(data)
  console.log('capture', n, JSON.stringify(data.selected), data.reloadBar)
}
async function launch(team, fromHome = false) {
  if (fromHome) {
    await page.goto(base.href)
    await ready()
    assert.ok(await $('#qasr-home').isVisible())
    const choices = ['#home-match', '#home-tdm', '#home-training']
    for (const [w, h] of [
      [844, 390],
      [568, 320],
    ]) {
      await page.setViewportSize({ width: w, height: h })
      for (const s of choices)
        assert.ok(
          !(await $(s).isVisible()),
          'mode should not appear before Play',
        )
      assert.ok(await $('#home-play').isVisible())
      await page.screenshot({ path: output + '/menu-before-' + w + '.png' })
      await tap('#home-play')
      assert.ok(await $('#home-mode-picker').isVisible())
      assert.equal(
        await $('#home-mode-picker .qasr-mode').count(),
        3,
        'exactly three modes after Play',
      )
      for (const s of choices) {
        assert.ok(await $(s).isVisible(), s + ' shown after Play')
        const r = await $(s).boundingBox()
        assert.ok(
          r &&
            r.width > 30 &&
            r.height > 22 &&
            r.x >= 0 &&
            r.x + r.width <= w + 1 &&
            r.y >= 0 &&
            r.y + r.height <= h + 1,
          s + ' fits landscape',
        )
      }
      await page.screenshot({ path: output + '/menu-picker-' + w + '.png' })
      await tap('#home-mode-back')
      assert.ok(
        !(await $('#home-mode-picker').isVisible()),
        'Back closes chooser',
      )
      assert.ok(
        !new URL(page.url()).searchParams.has('mode'),
        'cancel must not start a match',
      )
    }
    await page.setViewportSize({ width: 844, height: 390 })
    await tap('#home-play')
    await tap('#home-training')
    await tap('#home-' + team)
    await tap('#home-confirm-play')
    await tick(1).catch(() => {})
    await page.waitForURL(
      (u) =>
        u.searchParams.get('mode') === 'training' &&
        u.searchParams.get('team') === team,
    )
  } else {
    const u = new URL(base)
    u.searchParams.set('mode', 'training')
    u.searchParams.set('team', team)
    await page.goto(u.href)
  }
  await ready()
  assert.ok(!(await $('#qasr-home').isVisible()))
}
async function waitAsset(id) {
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(80)
    await tick(1)
    const s = await selected()
    if (s.id === id && s.art === 'original') break
  }
  const s = await selected()
  assert.deepEqual(
    s,
    { id, art: 'original' },
    id + ' actual original model, not a fallback',
  )
  assert.equal(loaded.size, 0, 'no imported model traffic')
}
async function equip(def) {
  if (def.category === 'knives') await selectWeaponSlot(2)
  else {
    await tap('#free-armory')
    await tap('#shop-cat-' + def.category)
    const button = $('#armory-grid [data-buy="' + def.id + '"]')
    assert.ok(
      await button.isEnabled(),
      def.id + ' offered in the normal armory',
    )
    await button.tap()
  }
  await tick(8)
  await waitAsset(def.id)
  await tick(6)
}
async function actionIsBusy() {
  return $('#reload').evaluate((el) => el.classList.contains('active'))
}
const phaseWidth = () =>
  $('#bar').evaluate((el) => parseFloat(el.style.width) || 0)
async function runItem(def) {
  await equip(def)
  const { id, capacity, reload, inspect } = def
  await shot(id + '-idle')
  // Contextual reload button turns into inspect when magazine is full,
  // including melee; park in the middle of the visible inspection motion.
  assert.equal(await $('#reload').getAttribute('data-icon'), 'inspect')
  await tap('#reload')
  if (id === 'dualies') {
    await tick(Math.max(1, Math.floor((inspect * 0.16) / 0.15)))
    assert.ok(await actionIsBusy())
    await shot(id + '-inspect-start')
    await tick(Math.max(1, Math.floor((inspect * 0.31) / 0.15)))
    assert.ok(await actionIsBusy())
    await shot(id + '-inspect')
    await tick(Math.max(1, Math.floor((inspect * 0.32) / 0.15)))
    assert.ok(await actionIsBusy())
    await shot(id + '-inspect-end')
  } else {
    await tick(Math.max(1, Math.floor((inspect * 0.43) / 0.15)))
    assert.ok(await actionIsBusy(), id + ' inspect in progress')
    await shot(id + '-inspect')
  }
  await tick(Math.ceil(inspect / 0.15) + 3)
  assert.ok(!(await actionIsBusy()), id + ' inspect completed')
  if (def.slot === 2) {
    await tap('#fire')
    await tick(1, true, 90)
    await shot(id + '-swing')
    await tick(12)
    await shot(id + '-restored')
    return
  }
  const ammo = Number(await read('#rounds'))
  assert.equal(ammo, capacity)
  await tap('#fire')
  await tick(1)
  assert.equal(
    Number(await read('#rounds')),
    capacity - 1,
    id + ' ordinary shot',
  )
  await tick(Math.ceil(def.interval / 0.15) + 3)
  assert.equal(await $('#reload').getAttribute('data-icon'), 'reload')
  await tap('#reload')
  // Check two visibly distinct reload poses rather than selecting an
  // arbitrary screen with the gun still in idle.
  await tick(Math.max(1, Math.floor((reload * 0.32) / 0.15)))
  const early = await phaseWidth()
  assert.ok(early > 10 && early < 65, id + ' early reload progress ' + early)
  await shot(id + '-reload-out')
  await tick(Math.max(1, Math.floor((reload * 0.35) / 0.15)))
  const late = await phaseWidth()
  assert.ok(late > early && late < 95, id + ' late reload progress ' + late)
  await shot(id + '-reload-in')
  await tick(Math.ceil(reload / 0.15) + 3)
  assert.equal(
    Number(await read('#rounds')),
    capacity,
    id + ' reload restored magazine',
  )
  assert.ok(!(await actionIsBusy()), id + ' reload completed')
  await shot(id + '-restored')
}
const plan = (
  process.env.QA_GRIP_IDS ||
  'usp,deagle,p250,dualies,m4a1,mp5,awp,scout,spas,knife-ct,ak47,knife-t'
)
  .split(',')
  .map((id) => {
    const d = weaponById(id)
    assert.ok(d, 'Unknown category ' + id)
    return d
  })
try {
  let team = null
  for (const def of plan) {
    const t = def.team === 't' ? 't' : 'ct'
    if (team !== t) {
      const first = team === null
      team = t
      await launch(team, first)
    }
    await runItem(def)
    console.log('PASS actual grip screen sequence', def.id)
  }
  assert.deepEqual(errors, [], 'no uncaught browser errors')
  assert.deepEqual(external, [], 'no runtime remote requests')
  assert.equal(loaded.size, 0, 'all 26 models must be local original art')
  console.log(
    'PASS representative idle + inspect + active reload + restored poses. Actual grip quality must still be judged visually.',
  )
} catch (e) {
  failures.push(e.message)
  console.error(e)
  await shot('failed').catch(() => {})
  process.exitCode = 1
} finally {
  await writeFile(
    output + '/summary.json',
    JSON.stringify(
      { captures, failures, errors, external, loaded: [...loaded] },
      null,
      2,
    ),
  )
  await browser.close()
}

async function selectWeaponSlot(slot) {
  await tap('#weapon-select')
  await tap('#weapon-wheel [data-slot="' + slot + '"]')
}
