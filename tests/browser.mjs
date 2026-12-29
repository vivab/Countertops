import assert from 'node:assert/strict'
import { chromium } from 'playwright'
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
page.on('console', (m) => {
  if (!m.text().includes('ReadPixels')) console.log(m.text().slice(0, 600))
})
import fs from 'node:fs'
await page.addInitScript(() => {
  let queue = []
  window.requestAnimationFrame = (f) => queue.push(f)
  let now
  window.sim = (frames, code, capture) => {
    if (code)
      for (const e of ['keydown', 'keyup'])
        window.dispatchEvent(new KeyboardEvent(e, { code }))
    now ??= performance.now()
    for (let i = 0; i < frames; i++) {
      let q = queue
      queue = []
      now += 150
      q.forEach((f) => f(now))
    }
    return [
      document.body.innerText,
      capture ? document.querySelector('canvas').toDataURL() : null,
    ]
  }
})
await page.goto(process.env.URL || 'http://127.0.0.1:3000/Countertops/?mode=training')
await page.waitForSelector('#loading', { state: 'detached', timeout: 60000 })
async function run(n, key, file) {
  const [txt, data] = await page.evaluate(
    ([n, k, file]) => window.sim(n, k, file),
    [n, key, file],
  )
  console.log(file, txt.replaceAll('\n', ' '))
  if (file && process.env.CAPTURES)
    fs.writeFileSync(
      process.env.CAPTURES + '/' + file + '.png',
      Buffer.from(data.split(',')[1], 'base64'),
    )
}
await run(4, null, 'ak')
assert.equal(await page.locator('#alt').isVisible(), false)
const session = await page.context().newCDPSession(page)
const center = async (id) =>
  page.locator(id).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })
const fire = await center('#fire'),
  stick = await center('#stick')
const touch = (type, touchPoints) =>
  session.send('Input.dispatchTouchEvent', { type, touchPoints })
assert.equal(await page.locator('#inspect').count(), 0)
assert.equal(await page.locator('#reload').getAttribute('data-icon'), 'inspect')
const reload = await center('#reload')
await touch('touchStart', [{ ...reload, id: 0 }])
await touch('touchEnd', [])
await run(1)
assert.ok(await page.locator('#reload').evaluate((el) => el.classList.contains('active')))
assert.equal(await page.locator('#rounds').textContent(), '30')
assert.equal(await page.locator('#bar').evaluate((el) => el.style.width), '0%')
await run(18) // Let the inspection finish before testing movement and firing.
assert.equal(await page.locator('#reload').evaluate((el) => el.classList.contains('active')), false)
const points = [
  { ...stick, id: 0 },
  { x: 500, y: 160, id: 1 },
  { ...fire, id: 2 },
]
await touch('touchStart', points)
await run(1)
assert.ok(Number(await page.locator('#rounds').textContent()) < 30)
assert.equal(await page.locator('#hit').textContent(), '+')
points[0].y -= 30
points[1].x += 20
await touch('touchMove', points)
await run(1)
assert.match(
  await page.locator('#stick div').getAttribute('style'),
  /translate/,
)
await touch('touchEnd', [])
assert.equal(await page.locator('#reload').getAttribute('data-icon'), 'reload')
await run(6, 'KeyR', 'reload')
assert.ok(
  (await page.locator('#bar').evaluate((el) => parseFloat(el.style.width))) > 0,
)
await run(4, 'Digit2', 'usp')
assert.match(await page.locator('#name').textContent(), /USP/)
assert.equal(await page.locator('#alt').isVisible(), true)
await touch('touchStart', [{ ...fire, id: 0 }])
await run(4)
await touch('touchEnd', [])
// Semi-automatic sidearms now fire one shot per distinct press.
assert.equal(await page.locator('#rounds').textContent(), '11')
await run(4, 'Digit3', 'knife')
assert.match(await page.locator('#name').textContent(), /НОЖ/i)
assert.equal(await page.locator('#reload').getAttribute('data-icon'), 'inspect')
await run(1, 'KeyR')
assert.ok(await page.locator('#reload').evaluate((el) => el.classList.contains('active')))
assert.equal(await page.locator('#bar').evaluate((el) => el.style.width), '0%')
await page.evaluate(() => document.querySelector('#options').click())
assert.ok(await page.locator('#menu').isVisible())
await page.evaluate(() => document.querySelector('#reset').click())
await run(1)
assert.equal(await page.locator('#rounds').textContent(), '30')
// Exercise NPC movement through the real settings control, then stop it.
await page.evaluate(() => {
  const motion = document.querySelector('#motion')
  motion.checked = true
  motion.dispatchEvent(new Event('input', { bubbles: true }))
})
await run(42, null, 'npc-motion')
await page.evaluate(() => {
  const motion = document.querySelector('#motion')
  motion.checked = false
  motion.dispatchEvent(new Event('input', { bubbles: true }))
})
await run(14)
await browser.close()
assert.deepEqual(errors, [])
