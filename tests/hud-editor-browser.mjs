import { mobileClock } from './mobile-clock.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const { browser, page, errors, base, $, tap, tick, ready } = await mobileClock()
const coords = async (id) => {
  const r = await $(id).boundingBox()
  assert.ok(r, id)
  return [r.x + r.width / 2, r.y + r.height / 2, r.width]
}
async function capture(name) {
  if (process.env.CAPTURES) {
    await mkdir(process.env.CAPTURES, { recursive: true })
    await page.screenshot({ path: process.env.CAPTURES + '/' + name + '.png' })
  }
}
try {
  await page.goto(new URL('?mode=training&team=t&weapon=ak47', base).href)
  await ready()
  await tick(6)
  await tick(1, false)
  const initial = await coords('#fire')
  await capture('training')
  await tap('#options')
  await tap('#edit-hud')
  assert.equal(await $('#hud-editor').isVisible(), true)
  const [a, b] = await coords('[data-control=fire]')
  assert.ok(Math.abs(a - initial[0]) < 2)
  const session = await page.context().newCDPSession(page)
  const touch = async (type, ...points) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    })
  await touch('touchStart', [a, b])
  await touch('touchMove', [a - 35, b + 10])
  await touch('touchMove', [a - 76, b - 12])
  await touch('touchEnd')
  await $('#hud-scale').fill('120')
  await $('#hud-alpha').fill('85')
  await capture('hud-editor')
  await tap('#hud-save')
  await page.reload()
  await ready()
  await tick(6)
  const [x, y, width] = await coords('#fire')
  assert.ok(
    Math.abs(x - a + 76) < 3 && Math.abs(y - b + 12) < 3,
    JSON.stringify({ x, y, a, b }),
  )
  assert.ok(Math.abs(width / initial[2] - 1.2) < 0.01)
  assert.equal(
    await $('#fire').evaluate((e) => getComputedStyle(e).opacity),
    '0.85',
  )
  const [sx, sy] = await coords('#stick')
  await touch('touchStart', [sx, sy], [390, 196], [x, y])
  await touch('touchMove', [sx + 24, sy - 27], [425, 185], [x, y])
  await tick(3)
  await tick(1, false)
  assert.ok(Number(await $('#rounds').textContent()) < 30)
  assert.match(await $('#stick div').getAttribute('style'), /translate/)
  await touch('touchEnd')
  await tap('#options')
  await tap('#edit-hud')
  await tap('#hud-reset')
  await tap('#hud-cancel')
  await $('#hud-editor').waitFor({ state: 'hidden' })
  assert.ok(Math.abs((await coords('#fire'))[0] - x) < 1)
  await tap('#edit-hud')
  await tap('#hud-reset')
  await tap('#hud-save')
  await page.waitForFunction(
    () => localStorage.getItem('ct.hud.layout.v1') === '{}',
    null,
    { polling: 100 },
  )
  await page.setViewportSize({ width: 568, height: 320 })
  await tap('#edit-hud')
  await capture('hud-compact')
  await tap('#hud-cancel')
  assert.deepEqual(errors, [])
  console.log(
    'HUD touch drag, scale, opacity, reload, three contacts, cancel/reset, small viewport OK',
  )
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
}
