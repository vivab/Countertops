import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

// Runs only against a fresh browser context with synthetic accounts. The sole
// seeded record models the legacy v1 schema; all new economy actions use taps.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--no-sandbox',
  ],
})
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
})
const page = await ctx.newPage()
const errors = [],
  external = []
page.on('request', (r) => {
  const u = new URL(r.url())
  if (
    ['http:', 'https:'].includes(u.protocol) &&
    u.origin !== new URL(url).origin
  )
    external.push(u.href)
})
page.on('pageerror', (e) => errors.push(String(e)))
page.setDefaultTimeout(12000)
const url = process.env.QASR_URL || 'http://127.0.0.1:3000/Countertops/'
const $ = (s) => page.locator(s)
const tap = (s) => $(s).tap()
const ready = () => $('#loading').waitFor({ state: 'detached', timeout: 90000 })
const n = async (s) => {
  const value = (await $(s).innerText()).replace(/[\s\u00a0\u202f]+/g, '')
  assert.match(value, /\d/, s + ' must show a numeric value')
  return Number(value.match(/\d+/)[0])
}
const wallet = async () => [await n('#hub-silver'), await n('#hub-gold')]
const counts = async () => [
  await n('#hub-count-regular'),
  await n('#hub-count-premium'),
]
const credentials = 'economy-fixture-only'
const auth = async (register) => {
  await tap(register ? '#hub-auth-register' : '#hub-auth-login')
  await $('#hub-username').fill('Economy_QA')
  await $('#hub-password').fill(credentials)
  await tap('#hub-auth-submit')
  await $('#hub-logout').waitFor()
}
const reload = async () => {
  await page.reload()
  await ready()
}
const enter = async () => {
  await tap('#home-profile')
  await tap('#hub-tab-crates')
}
const fit = () =>
  page.evaluate(() => {
    const d = document.querySelector('#profile-hub'),
      c = d.querySelector('.ct-hub-scroll'),
      r = d.getBoundingClientRect()
    return (
      d.open &&
      r.left >= -1 &&
      r.right <= innerWidth + 1 &&
      r.top >= -1 &&
      r.bottom <= innerHeight + 1 &&
      c.scrollWidth <= c.clientWidth + 2 &&
      document.documentElement.scrollWidth <= innerWidth + 1
    )
  })
const available = (s) =>
  $(s + ' option:not(:disabled)').evaluateAll((els) =>
    els.map((e) => ({ id: e.value, name: e.textContent })).filter((x) => x.id),
  )
const shot = async (name) => {
  if (process.env.CAPTURES) {
    await mkdir(process.env.CAPTURES, { recursive: true })
    await page.screenshot({ path: process.env.CAPTURES + '/' + name + '.png' })
  }
}
try {
  await page.goto(url)
  await ready()
  await enter()
  for (const kind of ['regular', 'premium'])
    assert.ok(await $('#hub-buy-' + kind).isDisabled(), 'no guest purchase')
  await tap('#hub-tab-profile')
  await auth(true)
  await tap('#hub-tab-crates')
  assert.deepEqual(await wallet(), [100, 0])
  assert.ok(
    await $('#hub-buy-premium').isDisabled(),
    'premium crate cannot be purchased with no gold',
  )
  assert.deepEqual(await counts(), [0, 0])
  assert.match(
    await $('#hub-gold-note').innerText(),
    /Пополнение пока недоступно/,
  )
  assert.ok(await fit(), 'portrait')
  for (const [width, height] of [
    [320, 568],
    [740, 430],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    assert.ok(await fit(), 'crate depot fits ' + width + 'x' + height)
    if (width === 740) {
      await page
        .locator('.ct-hub-scroll')
        .evaluate(
          (c) =>
            (c.scrollTop =
              c.querySelector('.ct-crate-grid').getBoundingClientRect().top -
              c.getBoundingClientRect().top +
              c.scrollTop),
        )
      await shot('eco-ready')
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  const ids = { regular: 'nightwatch', premium: 'mirage' }
  const names = { regular: 'Ночная смена', premium: 'Мираж' }
  for (const k of Object.keys(ids)) {
    assert.match(
      await $('#hub-buy-' + k).innerText(),
      /100/,
      'disclose cost before purchase',
    )
    assert.ok(
      await $('#hub-open-' + k).isDisabled(),
      'cannot open an empty inventory',
    )
    assert.ok(
      (await $('#profile-hub').innerText()).includes(names[k]),
      'disclose eligible cosmetic before purchase',
    )
  }
  await tap('#hub-buy-regular')
  assert.deepEqual(await wallet(), [0, 0])
  assert.deepEqual(await counts(), [1, 0])
  assert.ok(await $('#hub-buy-regular').isDisabled())
  assert.ok(await $('#hub-buy-premium').isDisabled())
  await tap('#hub-close')
  await reload()
  await enter()
  assert.deepEqual(await wallet(), [0, 0])
  assert.deepEqual(await counts(), [1, 0])
  await shot('eco-portrait')
  await page.setViewportSize({ width: 568, height: 320 })
  assert.ok(await fit(), 'compact landscape')
  await shot('eco-landscape')
  const claim = async (k) => {
    assert.ok(
      (await available('#hub-choice-' + k)).some((x) => x.id === ids[k]),
    )
    await $('#hub-choice-' + k).selectOption(ids[k])
    await tap('#hub-open-' + k)
    assert.match(await $('#hub-crate-reward').innerText(), new RegExp(names[k]))
    assert.ok(
      !(await available('#hub-choice-' + k)).some((x) => x.id === ids[k]),
      'no duplicate choice',
    )
    await tap('#hub-equip-reward')
    await tap('#hub-tab-profile')
    assert.ok((await $('.ct-hub-user').innerText()).includes(names[k]))
    await tap('#hub-tab-crates')
  }
  await claim('regular')
  assert.deepEqual(await counts(), [0, 0])
  await tap('#hub-tab-profile')
  await tap('#hub-logout')
  await tap('#hub-tab-crates')
  assert.ok(await $('#hub-buy-regular').isDisabled())
  await tap('#hub-close')
  await reload()
  await enter()
  assert.ok(
    await $('#hub-buy-premium').isDisabled(),
    'no silent sign-in after logout',
  )
  await tap('#hub-tab-profile')
  await auth(false)
  await tap('#hub-tab-crates')
  assert.deepEqual(await counts(), [0, 0])
  assert.deepEqual(await wallet(), [0, 0])

  // Simulate prior versions at the exact storage origin; preserve synthetic
  // account login verifier and identity, statistics, collection and links.
  const migrate = async (version) => {
    await page.evaluate((v) => {
      const key = 'countertops.profiles.v1',
        db = JSON.parse(localStorage.getItem(key))
      db.version = v
      for (const a of db.accounts) {
        delete a.displayName
        delete a.avatar
        if (v === 1) {
          delete a.silver
          delete a.gold
          delete a.crates
          a.credits = 357
        } else {
          delete a.credits
          a.silver = 357
          a.gold = 285
          a.crates = { regular: 0, premium: 1 }
        }
      }
      localStorage.setItem(key, JSON.stringify(db))
    }, version)
    await reload()
    await enter()
    assert.deepEqual(
      await wallet(),
      [357, 0],
      'legacy silver preserved; no demo gold',
    )
    assert.deepEqual(await counts(), [0, version === 2 ? 1 : 0])
  }
  await migrate(1)
  await tap('#hub-tab-profile')
  assert.ok((await $('.ct-hub-user').innerText()).includes(names.regular))
  await tap('#hub-tab-crates')
  await tap('#hub-buy-regular')
  await tap('#hub-buy-regular')
  assert.deepEqual(await wallet(), [157, 0])
  assert.deepEqual(await counts(), [2, 0])
  assert.ok(
    await $('#hub-buy-regular').isDisabled(),
    'do not sell more boxes than unowned rewards, even when player can afford them',
  )
  await migrate(2)
  assert.ok(
    await $('#hub-buy-premium').isDisabled(),
    'obsolete free demo gold cannot buy paid-only premium',
  )
  await claim('premium') // an already-held legacy premium crate remains owned
  assert.deepEqual(await counts(), [0, 0])
  await tap('#hub-close')
  await reload()
  await enter()
  assert.deepEqual(
    await wallet(),
    [357, 0],
    'no demo gold reissued after reload',
  )
  assert.deepEqual(await counts(), [0, 0])
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [], 'no external payment or avatar requests')
  console.log(
    'PASS production economy: guest/account, v1/v2 migration, exactly 100 S cost, premium still locked at 0 G, preserved legacy unopened box, disclosed choice/equip, no duplicates, persistence and five mobile layouts.',
  )
} finally {
  await browser.close()
}
