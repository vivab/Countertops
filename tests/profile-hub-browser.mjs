import assert from 'node:assert/strict'
import { chromium } from 'playwright'

// Real production DOM, native browser crypto and storage. Test names are
// synthetic, in a new disposable browser context; no real user data is read.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--no-sandbox',
  ],
})
const ctx = await browser.newContext({
  viewport: { width: 568, height: 320 },
  hasTouch: true,
  isMobile: true,
})
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
const url = process.env.QASR_URL || 'http://127.0.0.1:3000/Countertops/'
const $ = (s) => page.locator(s)
const tap = (s) => $(s).tap()
const ready = () => $('#loading').waitFor({ state: 'detached', timeout: 60000 })
const login = async (name, register = false) => {
  await tap(register ? '#hub-auth-register' : '#hub-auth-login')
  await $('#hub-username').fill(name)
  await $('#hub-password').fill('testonly-passphrase')
  await tap('#hub-auth-submit')
  await $('#hub-logout').waitFor({ state: 'visible', timeout: 15000 })
}
const badge = '[data-item="sirocco"]'
const fit = () =>
  page.evaluate(() => {
    const d = document.getElementById('profile-hub'),
      c = d.querySelector('.ct-hub-scroll'),
      r = d.getBoundingClientRect()
    return (
      d.open &&
      r.left >= -1 &&
      r.right <= innerWidth + 1 &&
      r.top >= -1 &&
      r.bottom <= innerHeight + 1 &&
      c.scrollWidth <= c.clientWidth + 2 &&
      d.querySelector('.ct-hub-head').getBoundingClientRect().bottom <=
        d.querySelector('.ct-hub-tabs').getBoundingClientRect().top + 1 &&
      Array.from(d.querySelectorAll('.ct-hub-tabs button')).every((b) => {
        const r = b.getBoundingClientRect()
        return (
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b
        )
      })
    )
  })
try {
  await page.goto(url)
  await ready()
  await tap('#home-market')
  assert.ok(await $(badge).isVisible())
  assert.ok(await $(badge + ' [data-action=buy]').isDisabled())
  assert.ok(await fit())
  await tap('#hub-tab-profile')
  await login('HubGuestA', true)
  assert.ok((await $('.ct-hub-user h3').textContent()).includes('HubGuestA'))
  await tap('#hub-tab-market')
  await tap(badge + ' [data-action=buy]')
  assert.match(await $('.ct-hub-wallet').textContent(), /20 S/)
  await tap(badge + ' [data-action=equip]')
  await tap('#hub-tab-profile')
  assert.equal(await $('.ct-hub-user p').textContent(), 'Сирокко')
  await tap('#hub-close')
  await page.reload()
  await ready()
  await tap('#home-profile')
  assert.equal(await $('.ct-hub-user p').textContent(), 'Сирокко')
  await tap('#hub-logout')
  await login('HubGuestB', true)
  await tap('#hub-tab-friends')
  await $('#hub-friend-name').fill('HubGuestA')
  await tap('#hub-friend-submit')
  assert.ok(
    await page
      .locator('[data-group=out]')
      .getByText('HubGuestA', { exact: true })
      .isVisible(),
  )
  await tap('#hub-tab-profile')
  await tap('#hub-logout')
  await login('HubGuestA')
  await tap('#hub-tab-friends')
  await page
    .locator('[data-group=in]')
    .getByRole('button', { name: 'Принять' })
    .tap()
  assert.ok(
    await page
      .locator('[data-group=friend]')
      .getByText('HubGuestB', { exact: true })
      .isVisible(),
  )
  await tap('[data-action=friend-card]')
  assert.match(await $('.ct-hub-friend-card').textContent(), /Матчи: 0/)
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await fit())
  await tap('#hub-tab-market')
  await tap(badge + ' [data-action=sell]')
  assert.match(
    await $(badge + ' [data-action=sell]').textContent(),
    /Подтвердить/,
  )
  await tap(badge + ' [data-action=sell]')
  assert.match(await $('.ct-hub-wallet').textContent(), /60 S/)
  await tap('#hub-close')
  await page
    .getByRole('button', { name: 'Играть', exact: true })
    .last()
    .waitFor({ state: 'visible' })
  assert.deepEqual(errors, [])
  console.log(
    'PASS profile hub: guest, two local accounts, persistence, shop/equip/resale, requests/acceptance, compact landscape and portrait.',
  )
} finally {
  await browser.close()
}
