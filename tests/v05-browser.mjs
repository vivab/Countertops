import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

// Actual mobile entry point. No privileged game state, artificial score,
// credits, account records, damage or lives are injected by this test.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--no-sandbox',
  ],
})
const base = new URL(
  process.env.QASR_URL || 'http://127.0.0.1:3000/Countertops/',
)
const context = await browser.newContext({
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1,
  viewport: { width: 568, height: 320 },
})
const page = await context.newPage()
page.setDefaultTimeout(15000)
const errors = [],
  external = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('crash', () => errors.push('browser crashed'))
page.on('request', (r) => {
  const u = new URL(r.url())
  if (
    (u.protocol === 'https:' || u.protocol === 'http:') &&
    u.origin !== base.origin
  )
    external.push(u.origin)
})
await page.addInitScript(() => {
  localStorage.setItem('ct.quality', 'Низкая')
  localStorage.setItem('ct.touch', 'true')
  let queue = [],
    nextId = 0,
    now,
    dead = false
  const ids = new Set()
  window.requestAnimationFrame = (f) => {
    queue.push([++nextId, f])
    return nextId
  }
  window.cancelAnimationFrame = (id) => ids.add(id)
  // Long unattended match: only skip GPU raster operations between visual
  // checkpoints. The normal renderer, Rapier, bots, UI and match clock run.
  for (const key of [
    'drawElements',
    'drawArrays',
    'drawElementsInstanced',
    'drawArraysInstanced',
  ]) {
    const proto = WebGL2RenderingContext.prototype,
      original = proto[key]
    proto[key] = function (...args) {
      if (!window.skipRaster) return original.apply(this, args)
    }
  }
  window.testLives = { deaths: 0, respawns: 0, botRespawns: 0, oldAlive: null }
  window.advanceFrames = (count, fast = false) => {
    window.skipRaster = fast
    try {
      now ??= performance.now()
      for (let i = 0; i < count; i++) {
        const callbacks = queue
        queue = []
        now += 150
        for (const [id, f] of callbacks) {
          if (!ids.delete(id)) f(now)
        }
        const hp = Number(document.querySelector('#hp')?.textContent)
        const life = window.testLives
        if (!dead && hp === 0) life.deaths++
        if (dead && hp > 0) life.respawns++
        dead = hp === 0
        const alive = ['#ct-alive', '#t-alive'].map((s) =>
          parseInt(document.querySelector(s)?.textContent || '0', 10),
        )
        if (
          life.oldAlive &&
          alive.some((n, k) => Number.isFinite(n) && n > life.oldAlive[k])
        )
          life.botRespawns++
        life.oldAlive = alive
      }
    } finally {
      window.skipRaster = false
    }
  }
})
const el = (s) => page.locator(s)
const tap = (s) => el(s).tap()
const ready = async () => {
  await page.waitForSelector('#loading', { state: 'detached', timeout: 90000 })
  await advance(1)
}
const advance = (n, fast = false) =>
  page.evaluate(([n, f]) => window.advanceFrames(n, f), [n, fast])
const shot = async (label) => {
  if (process.env.CAPTURES) {
    await mkdir(process.env.CAPTURES, { recursive: true })
    await page.screenshot({ path: `${process.env.CAPTURES}/${label}.png` })
  }
}
const visible = (s) => el(s).waitFor({ state: 'visible' })
async function checkHubTabs() {
  const box = await page.evaluate(() => {
    const header = document
      .querySelector('#profile-hub header')
      .getBoundingClientRect()
    const bar = document
      .querySelector('#profile-hub nav')
      .getBoundingClientRect()
    const centers = [
      ...document.querySelectorAll('#profile-hub nav button'),
    ].map((b) => {
      const r = b.getBoundingClientRect()
      return b.contains(
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      )
    })
    return { headerEnd: header.bottom, tabStart: bar.top, centers }
  })
  assert.ok(
    box.headerEnd <= box.tabStart + 1,
    'hub header overlaps the tab labels: ' + JSON.stringify(box),
  )
  assert.ok(
    box.centers.every(Boolean),
    'all tabs must receive taps: ' + JSON.stringify(box),
  )
}
const localPassword = 'QA_only_0.5_Not_A_Real_Password'
const numbers = (s) => Number(s.replace(/[^\d]/g, ''))
async function auth(user, register) {
  await tap(register ? '#hub-auth-register' : '#hub-auth-login')
  await el('#hub-username').fill(user)
  await el('#hub-password').fill(localPassword)
  await tap('#hub-auth-submit')
  await visible('#hub-logout')
  assert.equal(await el('.ct-hub-user h3').textContent(), user)
}
const credits = async () => numbers(await el('.ct-hub-wallet').textContent())
const stats = async () =>
  el('.ct-hub-stats').evaluate((el) =>
    Object.fromEntries(
      [...el.children].map((c) => [
        c.querySelector('dt').textContent,
        c.querySelector('dd').textContent,
      ]),
    ),
  )
const noXOverflow = async () =>
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    'home must fit width',
  )
try {
  await page.goto(base.href)
  await ready()
  await visible('#home-profile')
  await noXOverflow()
  await tap('#home-market')
  await visible('#profile-hub')
  await checkHubTabs()
  assert.ok((await el('[data-action=buy]').count()) >= 3)
  assert.ok(
    await el('[data-action=buy]').first().isDisabled(),
    'no checkout for guest',
  )
  await tap('#hub-tab-friends')
  await visible('#hub-friends-login')
  await tap('#hub-tab-profile')
  await auth('Qasr_A', true)
  await tap('#hub-tab-market')
  const initialGold = numbers(await el('#hub-gold').textContent())
  assert.equal(
    initialGold,
    0,
    'gold is only planned paid currency; no free initial gold',
  )
  const initialCredits = await credits(),
    item = el('.ct-hub-product')
      .filter({ has: el('[data-action=buy]:not(:disabled)') })
      .first()
  const id = await item.getAttribute('data-item'),
    title = await item.locator('h4').textContent(),
    cost = numbers(await item.locator('[data-action=buy]').textContent())
  const selected = el(`.ct-hub-product[data-item="${id}"]`)
  await item.locator('[data-action=buy]').tap()
  assert.equal(await credits(), initialCredits - cost)
  await selected.locator('[data-action=equip]').tap()
  await visible('.ct-hub-tag')
  await tap('#hub-tab-profile')
  assert.equal(await el('.ct-hub-user p').textContent(), title)
  await tap('#hub-tab-market')
  await tap('#hub-market-owned')
  assert.equal(await el('.ct-hub-product').count(), 1)
  const sold = numbers(
    await selected.locator('[data-action=sell]').textContent(),
  )
  await selected.locator('[data-action=sell]').tap()
  assert.equal(await credits(), initialCredits - cost)
  await selected.locator('[data-action=sell]').tap()
  assert.equal(await credits(), initialCredits - cost + sold)
  await tap('#hub-tab-profile')
  assert.notEqual(await el('.ct-hub-user p').textContent(), title)
  await tap('#hub-logout')
  await auth('Qasr_B', true)
  await tap('#hub-tab-friends')
  await el('#hub-friend-name').fill('Qasr_A')
  await tap('#hub-friend-submit')
  assert.match(await el('[data-group=out]').innerText(), /Qasr_A/)
  await tap('#hub-tab-profile')
  await tap('#hub-logout')
  await auth('Qasr_A', false)
  await tap('#hub-tab-friends')
  assert.match(await el('[data-group=in]').innerText(), /Qasr_B/)
  await el('[data-group=in]').getByRole('button', { name: 'Принять' }).tap()
  assert.match(await el('[data-group=friend]').innerText(), /Qasr_B/)
  await tap('[data-action=friend-card]')
  assert.match(await el('.ct-hub-friend-card').innerText(), /Уровень 1/)
  await tap('#hub-close')
  await page.reload()
  await ready()
  await tap('#home-profile')
  assert.equal(await el('.ct-hub-user h3').textContent(), 'Qasr_A')
  await tap('#hub-tab-friends')
  assert.match(await el('[data-group=friend]').innerText(), /Qasr_B/)
  await tap('#hub-tab-profile')
  await tap('#hub-logout')
  await auth('Qasr_B', false)
  await tap('#hub-tab-friends')
  assert.match(await el('[data-group=friend]').innerText(), /Qasr_A/)
  await el('[data-group=friend]').getByRole('button', { name: 'Убрать' }).tap()
  assert.doesNotMatch(await el('[data-group=friend]').innerText(), /Qasr_A/)
  await tap('#hub-tab-profile')
  await tap('#hub-logout')
  await auth('Qasr_A', false)
  await tap('#hub-tab-friends')
  assert.doesNotMatch(await el('[data-group=friend]').innerText(), /Qasr_B/)
  await tap('#hub-tab-profile')
  assert.equal((await stats()).Матчи, '0')
  await page.setViewportSize({ width: 390, height: 844 })
  await checkHubTabs()
  await shot('05-profile-portrait')
  await tap('#hub-close')
  await noXOverflow()
  await tap('#home-market')
  await visible('#hub-market-owned')
  await shot('05-market-portrait')
  await page.setViewportSize({ width: 568, height: 320 })
  await checkHubTabs()
  await shot('05-market-mobile')
  await tap('#hub-close')
  assert.ok(
    !(await page.evaluate(
      (p) =>
        [...Object.values(localStorage), ...Object.values(sessionStorage)].some(
          (x) => String(x).includes(p),
        ),
      localPassword,
    )),
    'raw test password must not appear in persisted records',
  )
  console.log(
    'PASS three mobile profile flows: registration, session, friend requests, catalog/equip/sale and original balances',
  )
  await tap('#home-play')
  await visible('#home-mode-picker')
  await tap('#home-tdm')
  await tap('#home-ct')
  await shot('05-home-selected')
  await tap('#home-confirm-play')
  await advance(1).catch(() => {})
  await page.waitForURL((u) => u.searchParams.get('mode') === 'tdm')
  await ready()
  await visible('#qasr-score')
  assert.ok(!(await el('#qasr-economy').isVisible()))
  assert.ok(!(await el('#objective-action').isVisible()))
  assert.equal(await el('#ct-alive').textContent(), '5/5')
  assert.equal(await el('#t-alive').textContent(), '5/5')
  assert.equal(
    await el('#match-reward').isVisible(),
    false,
    'no pre-match payment or receipt',
  )
  const initial = await el('#round-timer').textContent()
  await page.keyboard.down('KeyW')
  await advance(36, true)
  await page.keyboard.up('KeyW')
  await advance(1)
  assert.notEqual(await el('#round-timer').textContent(), initial)
  await shot('05-tdm-live')
  let ended = false
  for (let i = 0; i < 38; i++) {
    await advance(60, true)
    if (
      /заверш/i.test(await el('#match-phase').textContent()) ||
      (await el('#round-timer').textContent()) === '0:00'
    ) {
      ended = true
      break
    }
  }
  assert.ok(ended, 'an actual 5v5 game must finish')
  await advance(1)
  const scores = await Promise.all(
    ['#ct-score', '#t-score'].map((s) => el(s).textContent().then(Number)),
  )
  assert.ok(
    scores[0] + scores[1] > 0,
    'bot eliminations must score in the real entry point',
  )
  const lives = await page.evaluate(() => window.testLives)
  assert.ok(
    lives.botRespawns > 0,
    'the roster must show real respawns after eliminations',
  )
  await visible('#match-reward')
  const receipt = {
    silver: numbers(await el('#reward-silver').textContent()),
    xp: numbers(await el('#reward-xp').textContent()),
  }
  assert.equal(
    (await el('#reward-crate').textContent()).trim(),
    '',
    'first match is not a crate milestone',
  )
  assert.equal(
    await el('#reward-gold').isVisible(),
    false,
    'gold never awarded by completed match',
  )
  assert.equal(
    await el('#reward-level').isVisible(),
    false,
    'first match with no XP threshold crossing',
  )
  await shot('05-tdm-result')
  await advance(30, true)
  await tap('#options')
  await tap('#home-return')
  await advance(1).catch(() => {})
  await page.waitForURL((u) => !u.searchParams.has('mode'))
  await ready()
  await tap('#home-profile')
  const result = await stats()
  assert.deepEqual(
    await el('#hub-xp-progress').evaluate((n) => [n.value, n.max]),
    [receipt.xp, 250],
  )
  assert.equal(result.Матчи, '1', 'match reward must only be granted once')
  assert.equal(
    numbers(result.Выбывания),
    lives.deaths,
    'profile deaths should be observed local player eliminations',
  )
  assert.equal(numbers(result.Победы), Number(scores[0] > scores[1]))
  assert.equal(numbers(result.Ничьи), Number(scores[0] === scores[1]))
  const won = scores[0] > scores[1],
    tied = scores[0] === scores[1]
  assert.deepEqual(receipt, {
    silver:
      (won ? 50 : tied ? 35 : 25) +
      2 * Math.min(20, numbers(result.Устранения)),
    xp:
      60 +
      (won ? 50 : tied ? 25 : 0) +
      5 * Math.min(20, numbers(result.Устранения)),
  })
  assert.equal(
    await credits(),
    initialCredits - cost + sold + receipt.silver,
    'real match paid silver exactly once',
  )
  assert.equal(
    numbers(await el('#hub-gold').textContent()),
    initialGold,
    'match must not mint gold',
  )
  await tap('#hub-close')
  await page.reload()
  await ready()
  await tap('#home-profile')
  assert.equal(await credits(), initialCredits - cost + sold + receipt.silver)
  assert.equal(numbers(await el('#hub-gold').textContent()), initialGold)
  assert.equal((await stats()).Матчи, '1')
  const progress = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('countertops.profiles.v1')).accounts.find(
        (a) => a.username === 'Qasr_A',
      ).stats.xp,
  )
  assert.equal(progress, receipt.xp, 'XP granted exactly once and persists')
  await shot('05-profile-result')
  // An explicitly synthetic OLD record near a level boundary. No game state,
  // score, or new result is injected; the next reward comes from a second
  // completed real match. Exactly 14 historical matches and XP 1,590.
  await page.evaluate(() => {
    const key = 'countertops.profiles.v1',
      db = JSON.parse(localStorage.getItem(key))
    const a = db.accounts.find((a) => a.username === 'Qasr_A')
    db.version = 2
    for (const u of db.accounts) {
      delete u.displayName
      delete u.avatar
    }
    a.stats.xp = 1590
    a.stats.matches = 14
    a.stats.wins = 10
    a.stats.draws = 0
    a.stats.kills = 50
    a.matches = Array.from({ length: 14 }, (_, i) => 'legacy-qa-' + i)
    localStorage.setItem(key, JSON.stringify(db))
  })
  await tap('#hub-close')
  await page.reload()
  await ready()
  await tap('#home-profile')
  assert.deepEqual(
    await el('#hub-xp-progress').evaluate((n) => [n.value, n.max]),
    [540, 550],
  )
  const priorSilver = await credits()
  await tap('#hub-close')
  await tap('#home-play')
  await visible('#home-mode-picker')
  await tap('#home-tdm')
  await tap('#home-confirm-play')
  await advance(1).catch(() => {})
  await page.waitForURL((u) => u.searchParams.get('mode') === 'tdm')
  await ready()
  let milestoneEnded = false
  for (let i = 0; i < 40; i++) {
    await advance(60, true)
    if (/заверш/i.test(await el('#match-phase').textContent())) {
      milestoneEnded = true
      break
    }
  }
  assert.ok(milestoneEnded)
  await visible('#match-reward')
  assert.match(await el('#reward-level').textContent(), /уровень: 5/i)
  assert.equal(
    numbers(await el('#reward-crate').textContent()),
    2,
    'level 5 and match 15 each earn a regular crate',
  )
  const milestone = {
    xp: numbers(await el('#reward-xp').textContent()),
    silver: numbers(await el('#reward-silver').textContent()),
  }
  await advance(1) // restore actual visible rendering after accelerated frames
  await shot('05-level-milestone')
  await advance(30, true)
  await tap('#options')
  await tap('#home-return')
  await advance(1).catch(() => {})
  await page.waitForURL((u) => !u.searchParams.has('mode'))
  await ready()
  await tap('#home-profile')
  assert.equal((await stats()).Матчи, '15')
  assert.equal(numbers((await stats()).Ящики), 2)
  assert.equal(await credits(), priorSilver + milestone.silver)
  assert.deepEqual(
    await el('#hub-xp-progress').evaluate((n) => [n.value, n.max]),
    [milestone.xp - 10, 650],
  )
  assert.equal(numbers(await el('#hub-gold').textContent()), 0)
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('05-level-profile')
  await page.setViewportSize({ width: 568, height: 320 })
  await tap('#hub-logout')
  await tap('#hub-close')
  const dbKey = 'countertops.profiles.v1'
  const baseline = await page.evaluate((k) => localStorage.getItem(k), dbKey)
  await tap('#home-play')
  await visible('#home-mode-picker')
  await tap('#home-tdm')
  await tap('#home-confirm-play')
  await advance(1).catch(() => {})
  await page.waitForURL((u) => u.searchParams.get('mode') === 'tdm')
  await ready()
  let guestEnded = false
  for (let i = 0; i < 40; i++) {
    await advance(60, true)
    if (/заверш/i.test(await el('#match-phase').textContent())) {
      guestEnded = true
      break
    }
  }
  assert.ok(guestEnded, 'guest match completed by real bots')
  assert.equal(
    await el('#match-reward').isVisible(),
    false,
    'no persisted payout or receipt for guest',
  )
  assert.equal(
    await page.evaluate((k) => localStorage.getItem(k), dbKey),
    baseline,
    'guest match must leave every local account untouched',
  )
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  console.log(
    'PASS real mobile 5v5 TDM end, scoring, individual respawns and persisted one-time actual result',
    JSON.stringify({ scores, lives, result, receipt }),
  )
} finally {
  await browser.close()
}
