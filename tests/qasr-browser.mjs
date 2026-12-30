import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import fs from 'node:fs'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--no-sandbox'],
})
const page = await browser.newPage({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
})
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('crash', () => errors.push('Browser page crashed'))
await page.addInitScript(() => {
  let queue = [],
    now
  window.requestAnimationFrame = (f) => {
    queue.push(f)
    return queue.length
  }
  window.qasrStep = (frames = 1) => {
    now ??= performance.now()
    for (let i = 0; i < frames; i++) {
      const callbacks = queue
      queue = []
      now += 150
      callbacks.forEach((f) => f(now))
    }
  }
})
const base = process.env.QASR_URL || 'http://127.0.0.1:3000/Countertops/'
const tick = (frames) => page.evaluate((n) => window.qasrStep(n), frames)
const ready = () =>
  page.waitForSelector('#loading', { state: 'detached', timeout: 60000 })
const capture = async (name) => {
  if (process.env.CAPTURES)
    await page.screenshot({
      path: process.env.CAPTURES + '/' + name + '.png',
    })
}
try {
  await page.goto(base)
  await ready()
  await tick(1)
  assert.ok(await page.locator('#qasr-home').isVisible())
  assert.equal(await page.locator('#home-mode-picker').isVisible(), false)
  for (const id of ['match', 'tdm', 'training', 'ct', 't'])
    assert.equal(await page.locator('#home-' + id).isVisible(), false)
  await page.waitForFunction(() => {
    const p = document.getElementById('home-portrait')
    return p.naturalWidth > 0 && !p.hidden
  })
  const initialAssets = await page.evaluate(() =>
    performance.getEntriesByType('resource').map(e => new URL(e.name).pathname),
  )
  assert.ok(!initialAssets.some(path => /kit\.glb|gear-ao\.json|\/finishes\/|\/assets\/main-.*\.js/.test(path)),
    'the lobby does not fetch the game bundle, models or weapon textures')
  await capture('home')
  await page.locator('#home-play').tap()
  assert.ok(await page.locator('#home-mode-picker').isVisible())
  assert.equal(
    await page.locator('#home-match').getAttribute('aria-pressed'),
    'true',
  )
  await page.locator('#home-t').tap()
  await page.waitForFunction(() => {
    const p = document.getElementById('home-portrait')
    return p.src.endsWith('qasr-t.webp') && p.naturalWidth > 0 && !p.hidden
  })
  await capture('home-t')
  await page.locator('#home-confirm-play').tap()
  await tick(1).catch(() => {})
  await page.waitForURL(/mode=match&team=t/)
  await ready()
  await tick(1)
  assert.equal(await page.locator('#qasr-home').isVisible(), false)
  assert.ok(await page.locator('#qasr-score').isVisible())
  assert.ok(await page.locator('#qasr-mapbox').isVisible())
  assert.equal(await page.locator('#ct-alive').textContent(), '5/5')
  assert.equal(await page.locator('#t-alive').textContent(), '5/5')
  assert.equal(await page.locator('#match-money').textContent(), '$1200')
  await capture('match-spawn')
  await page.locator('#buy-button').tap()
  assert.ok(await page.locator('#qasr-buy').isVisible())
  const timer = await page.locator('#round-timer').textContent()
  await tick(10)
  assert.equal(await page.locator('#round-timer').textContent(), timer)
  await capture('buy')
  await page.locator('#buy-rifle').tap()
  await tick(3)
  assert.equal(await page.locator('#match-money').textContent(), '$200')
  assert.match(await page.locator('#name').textContent(), /АК/)
  await capture('ak-ready')
  await page.locator('#buy-button').tap()
  assert.ok(await page.locator('#buy-rifle').isDisabled())
  await page.locator('#buy-ammo').tap()
  await tick(3)
  assert.equal(await page.locator('#match-money').textContent(), '$0')
  // Prepare a full live-round transition in the actual game entrypoint.
  await page.locator('#options').tap()
  await page.locator('#quality').selectOption({ index: 0 })
  await page.locator('#resume').tap()
  for (let group = 0; group < 18; group++) {
    await tick(6)
    if (group % 3 === 0)
      console.log(
        'round smoke',
        group,
        page.url(),
        await page.locator('#round-timer').textContent({ timeout: 60000 }),
      )
  }
  assert.match(await page.locator('#match-phase').textContent(), /РАУНД/)
  assert.notEqual(await page.locator('#round-timer').textContent(), '0:00')
  await capture('match-live')
  await page.locator('#options').tap()
  assert.ok(await page.locator('#menu').isVisible())
  await capture('settings')
  await page.locator('#home-return').tap()
  await tick(1).catch(() => {})
  await page.waitForURL((url) => !url.searchParams.has('mode'))
  await ready()
  await tick(1)
  assert.ok(await page.locator('#qasr-home').isVisible())
  await page.locator('#home-play').tap()
  await page.locator('#home-training').tap()
  await page.locator('#home-confirm-play').tap()
  await tick(1).catch(() => {})
  await page.waitForURL(/mode=training/)
  await ready()
  await tick(3)
  assert.equal(await page.locator('#qasr-score').isVisible(), false)
  assert.equal(await page.locator('#rounds').textContent(), '30')
  await capture('training')
  assert.deepEqual(errors, [])
  console.log(
    'PASS QASR home, mode/team launch, 5v5 roster, buy menu, credits, pause and return to training',
  )
} catch (error) {
  console.error('Browser diagnostic:', page.url(), errors)
  try {
    console.error(
      (await page.locator('body').innerText({ timeout: 3000 })).slice(0, 600),
    )
    await capture('failure')
  } catch {}
  throw error
} finally {
  await browser.close()
}
