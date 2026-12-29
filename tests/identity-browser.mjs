import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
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
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1,
})
const page = await ctx.newPage()
const base = new URL(
  process.env.QASR_URL || 'http://127.0.0.1:3000/Countertops/',
)
const errors = [],
  external = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('request', (r) => {
  const u = new URL(r.url())
  if (['http:', 'https:'].includes(u.protocol) && u.origin !== base.origin)
    external.push(u.href)
})
const $ = (s) => page.locator(s),
  tap = (s) => $(s).tap()
const ready = () => $('#loading').waitFor({ state: 'detached', timeout: 90000 })
const profile = () => tap('#home-profile')
const name = () => $('.ct-hub-user h3').innerText()
const progress = () => $('#hub-xp-progress').evaluate((n) => [n.value, n.max])
const pass = 'Only_synthetic_Identity_qa'
const auth = async (user, register = false) => {
  await tap(register ? '#hub-auth-register' : '#hub-auth-login')
  await $('#hub-username').fill(user)
  await $('#hub-password').fill(pass)
  await tap('#hub-auth-submit')
  await $('#hub-logout').waitFor({ state: 'visible' })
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
const shot = async (label) => {
  if (process.env.CAPTURES) {
    await mkdir(process.env.CAPTURES, { recursive: true })
    await page.screenshot({ path: process.env.CAPTURES + '/' + label + '.png' })
  }
}
try {
  await page.goto(base.href)
  await ready()
  await profile()
  await auth('IdentityQA_A', true)
  assert.equal(await name(), 'IdentityQA_A')
  assert.match(await $('#hub-player-login').innerText(), /IdentityQA_A/)
  assert.deepEqual(await progress(), [0, 250])
  // Genuine legacy-schema fixture of an older local account with earned XP.
  // Never inject live match scores, credits or profile results during gameplay.
  await page.evaluate(() => {
    const key = 'countertops.profiles.v1',
      db = JSON.parse(localStorage.getItem(key))
    db.version = 2
    const a = db.accounts.find((a) => a.username === 'IdentityQA_A')
    delete a.displayName
    delete a.avatar
    a.stats.xp = 640
    localStorage.setItem(key, JSON.stringify(db))
  })
  await page.reload()
  await ready()
  await profile()
  assert.equal(await name(), 'IdentityQA_A')
  assert.deepEqual(
    await progress(),
    [40, 450],
    'legacy total XP becomes level 3 without loss',
  )
  assert.match(await $('#hub-total-xp').innerText(), /640/)
  await tap('#hub-edit-identity')
  await $('#hub-display-name').fill('Лис QASR')
  await tap('[data-avatar=sirocco]')
  await tap('#hub-cancel-identity')
  assert.equal(await name(), 'IdentityQA_A', 'cancel leaves name unchanged')
  await tap('#hub-edit-identity')
  await $('#hub-display-name').fill('Лис QASR')
  await tap('[data-avatar=sirocco]')
  assert.equal(
    await $('[data-avatar=sirocco]').getAttribute('aria-pressed'),
    'true',
  )
  await tap('#hub-save-identity')
  await $('#hub-player-login').waitFor()
  assert.equal(await name(), 'Лис QASR')
  assert.match(await $('#hub-player-login').innerText(), /IdentityQA_A/)
  await tap('#hub-close')
  assert.match(await $('#home-profile').getAttribute('title'), /Лис QASR/)
  await page.reload()
  await ready()
  await profile()
  await tap('#hub-edit-identity')
  assert.equal(await $('#hub-display-name').inputValue(), 'Лис QASR')
  assert.equal(
    await $('[data-avatar=sirocco]').getAttribute('aria-pressed'),
    'true',
    'preset survives reload',
  )
  // Only test-created synthetic bitmap, no user photo or filesystem access.
  const uri = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const x = c.getContext('2d')
    x.fillStyle = '#175c8a'
    x.fillRect(0, 0, 64, 64)
    x.fillStyle = '#f9c665'
    x.fillRect(16, 16, 32, 32)
    return c.toDataURL('image/png')
  })
  await $('#hub-avatar-file').setInputFiles({
    name: 'synthetic-avatar.png',
    mimeType: 'image/png',
    buffer: Buffer.from(uri.split(',')[1], 'base64'),
  })
  // Await asynchronously decoded and normalized candidate avatar.
  await page.waitForFunction(() =>
    [...document.querySelectorAll('#profile-hub img')].some(
      (i) =>
        i.complete && i.naturalWidth > 0 && i.src.startsWith('data:image/'),
    ),
  )
  await tap('#hub-save-identity')
  await $('#hub-player-avatar .ct-avatar-art img').waitFor()
  const image = await $('#hub-player-avatar .ct-avatar-art img').getAttribute(
    'src',
  )
  assert.match(image, /^data:image\/(png|jpeg|webp);base64,/)
  assert.equal(await name(), 'Лис QASR')
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    assert.ok(await fit(), 'profile fits ' + width + 'x' + height)
    await tap('#hub-edit-identity')
    assert.ok(await fit(), 'editor fits ' + width + 'x' + height)
    await tap('#hub-cancel-identity')
    assert.equal(await name(), 'Лис QASR')
  }
  await shot('identity-portrait')
  await tap('#hub-logout')
  await auth('IdentityQA_B', true)
  await tap('#hub-tab-friends')
  await $('#hub-friend-name').fill('IdentityQA_A')
  await tap('#hub-friend-submit')
  assert.match(await $('[data-group=out]').innerText(), /IdentityQA_A/)
  await tap('#hub-tab-profile')
  await tap('#hub-logout')
  await auth('IdentityQA_A')
  assert.equal(
    await name(),
    'Лис QASR',
    'original login unchanged after renaming',
  )
  assert.equal(
    await $('#hub-player-avatar .ct-avatar-art img').getAttribute('src'),
    image,
  )
  assert.deepEqual(await progress(), [40, 450])
  await tap('#hub-tab-friends')
  await $('[data-group=in]').getByRole('button', { name: 'Принять' }).tap()
  await tap('#hub-tab-profile')
  await tap('#hub-logout')
  await auth('IdentityQA_B')
  await tap('#hub-tab-friends')
  await tap('[data-action=friend-card]')
  assert.equal(
    await $('.ct-hub-friend-card .ct-friend-display-name').innerText(),
    'Лис QASR',
  )
  assert.equal(
    await $('.ct-hub-friend-card .ct-avatar-art img').getAttribute('src'),
    image,
  )
  await shot('identity-friend')
  await tap('#hub-tab-profile')
  await tap('#hub-logout')
  await auth('IdentityQA_A')
  await tap('#hub-edit-identity')
  await tap('#hub-avatar-reset')
  await tap('#hub-save-identity')
  await $('#hub-player-avatar').waitFor()
  assert.equal(
    await $('#hub-player-avatar img').count(),
    0,
    'reset removes uploaded avatar',
  )
  await tap('#hub-close')
  await page.reload()
  await ready()
  await profile()
  assert.equal(await $('#hub-player-avatar img').count(), 0)
  assert.equal(await name(), 'Лис QASR')
  assert.deepEqual(await errors, [])
  assert.deepEqual(
    await external,
    [],
    'no data or picture sent outside local origin',
  )
  console.log(
    'PASS profile identity: XP migration, nickname save/cancel/reload and stable login, preset + synthetic PNG + reset, friend avatar/card, four mobile viewports and no outgoing requests.',
  )
} finally {
  await browser.close()
}
