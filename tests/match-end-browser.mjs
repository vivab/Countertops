import { mobileClock } from './mobile-clock.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

// Use a development build. Replace only elapsed time and the losing roster
// in the simulation. The game loop, DOM, round transitions and inputs are real.
const { browser, page, errors, base, $, tap, tick, ready, read } =
  await mobileClock('http://127.0.0.1:5173/Countertops/')
const capture = async (name) => {
  if (process.env.CAPTURES) {
    await mkdir(process.env.CAPTURES, { recursive: true })
    await page.screenshot({ path: process.env.CAPTURES + '/' + name + '.png' })
  }
}
async function start(mode) {
  // Reproduce a cold phone load. The first draw must use the small fallback
  // before the full-resolution material reaches the renderer.
  const surface = '**/third-party/environment/wood-color.webp'
  let allowTexture
  const gate = new Promise((resolve) => {
    allowTexture = resolve
  })
  const loaded = page.waitForResponse(surface, { timeout: 90000 })
  await page.route(surface, async (route) => {
    await gate
    await route.continue()
  })
  await page.goto(new URL('?mode=' + mode + '&team=ct', base).href, {
    waitUntil: 'domcontentloaded',
  })
  await ready()
  allowTexture()
  await (await loaded).finished()
  await page.unroute(surface)
  await page.waitForLoadState('networkidle')
  await tick(8)
  await tick(1, false)
  const glError = await page.evaluate(() =>
    document.getElementById('game').getContext('webgl2').getError(),
  )
  assert.equal(glError, 0, 'full-size surface upload failed')
  await capture(mode + '-start')
  await page.evaluate(async (mode) => {
    const classic = mode === 'match'
    const module = classic ? 'qasr-match' : 'team-battle'
    const entry = performance
      .getEntriesByType('resource')
      .find((o) => o.name.includes('/src/' + module + '.ts'))
    if (!entry) throw Error('Run match-end-browser with the Vite dev server')
    const api = await import(entry.name)
    const proto = (classic ? api.QasrMatch : api.TeamBattle).prototype
    const real = proto.tick
    proto.tick = function (dt, ps) {
      if (!window.finishGame || dt === 0) return real.call(this, dt, ps)
      if (!classic || this.phase !== 'live')
        return real.call(this, this.time, ps)
      return real.call(
        this,
        dt,
        ps.map((p) => (p.team === 1 ? { ...p, alive: false } : p)),
      )
    }
  }, mode)
}
async function finish(withReward = false) {
  await page.evaluate(() => (window.finishGame = true))
  await tick(4)
  await page.evaluate(() => (window.finishGame = false))
  assert.ok(await $('#result').isVisible())
  assert.equal(await $('#match-reward').isVisible(), withReward)
  assert.ok(await $('#rematch').isVisible())
  assert.ok(await $('#leave-match').isVisible())
}
async function menu() {
  await page.waitForURL((u) => !u.searchParams.has('mode'))
  await ready()
  assert.ok(await $('#home-play').isVisible())
}
try {
  await start('match')
  await finish()
  assert.equal(await $('#outcome').textContent(), 'Победа')
  assert.equal(await read('#final-ct'), '5')
  assert.equal(await read('#final-t'), '0')
  await capture('victory')
  await tap('#rematch')
  await tick(3, false)
  assert.ok(!(await $('#result').isVisible()))
  assert.equal(await read('#ct-score'), '0')
  assert.equal(await read('#t-score'), '0')
  assert.equal(await read('#match-money'), '$1200')
  assert.equal(await read('#ct-alive'), '5/5')
  await finish()
  assert.equal(await read('#final-ct'), '5')
  await tap('#leave-match')
  await menu()
  await page.evaluate(async () => {
    const entry = performance
      .getEntriesByType('resource')
      .find((o) => o.name.includes('/src/profile-store.ts'))
    const { profiles } = await import(entry.name)
    await profiles.register('Clock_Player', 'LocalTest123')
  })
  await start('tdm')
  await finish(true)
  assert.match(await read('#reward-xp'), /[1-9]\d* XP/)
  const savedMatches = () =>
    page.evaluate(async () => {
      const entry = performance
        .getEntriesByType('resource')
        .find((o) => o.name.includes('/src/profile-store.ts'))
      const { profiles } = await import(entry.name)
      return profiles.current().stats.matches
    })
  assert.equal(await savedMatches(), 1)
  assert.equal(await $('#outcome').textContent(), 'Ничья')
  await capture('draw')
  await tap('#rematch')
  await tick(2)
  assert.equal(await read('#ct-score'), '0')
  assert.equal(await read('#t-score'), '0')
  await finish(true)
  await tick(28)
  assert.equal(await savedMatches(), 2)
  await tick(107)
  await menu()
  assert.deepEqual(errors, [])
  console.log(
    'PASS guest, 5 wins, clean rematch, menu, TDM draw, one reward per match, auto-return',
  )
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
}
