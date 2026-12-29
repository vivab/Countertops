import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

// The game entry point, inputs, shop, physics, inventory and real time-step
// simulation stay intact. Only the animation clock is deterministic; skip
// intermediate raster calls between checkpoints when fast-forwarding.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--no-sandbox',
  ],
})
const base = new URL(
  process.env.QASR_URL || 'http://127.0.0.1:4173/Countertops/',
)
const page = await browser.newPage({
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
  viewport: { width: 844, height: 390 },
})
page.setDefaultTimeout(15000)
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('crash', () => errors.push('Page crashed'))
await page.addInitScript(() => {
  localStorage.setItem('ct.quality', 'Низкая')
  localStorage.setItem('ct.touch', 'true')
  let queue = [],
    clock,
    id = 0
  const cancelled = new Set()
  window.requestAnimationFrame = (fn) => {
    queue.push([++id, fn])
    return id
  }
  window.cancelAnimationFrame = (id) => {
    cancelled.add(id)
  }
  for (const key of [
    'drawElements',
    'drawArrays',
    'drawElementsInstanced',
    'drawArraysInstanced',
  ]) {
    const proto = WebGL2RenderingContext.prototype,
      native = proto[key]
    proto[key] = function (...args) {
      if (!window.testSkipRaster) return native.apply(this, args)
    }
  }
  // Observe only actual drawing presented to the player. Never inspect bot
  // coordinates, inject radar state, or move an entity in this verification.
  const proto = CanvasRenderingContext2D.prototype
  const wrap = (name, inspect) => {
    const next = proto[name]
    proto[name] = function (...args) {
      if (this.canvas.id === 'qasr-minimap') inspect(this, args)
      return next.apply(this, args)
    }
  }
  window.drawnMarks = { filled: [], rings: [] }
  wrap('drawImage', () => {
    window.drawnMarks = { filled: [], rings: [] }
  })
  wrap('arc', (ctx, args) => {
    ctx.testArc = args.slice(0, 2)
  })
  wrap('fill', (ctx) => {
    if (ctx.fillStyle === '#ff4855') window.drawnMarks.filled.push(ctx.testArc)
  })
  wrap('stroke', (ctx) => {
    if (ctx.strokeStyle === '#ff5a63') window.drawnMarks.rings.push(ctx.testArc)
  })
  window.testTick = (n, fast) => {
    clock ??= performance.now()
    window.testSkipRaster = fast
    try {
      for (let i = 0; i < n; i++) {
        clock += 150
        const set = queue
        queue = []
        for (const [id, fn] of set) if (!cancelled.delete(id)) fn(clock)
      }
    } finally {
      window.testSkipRaster = false
    }
  }
})

const $ = (s) => page.locator(s),
  tap = (s) => $(s).tap()
const tick = (n = 1, fast = true) =>
  page.evaluate(([v, f]) => window.testTick(v, f), [n, fast])
const go = async (mode, t = 'ct') => {
  const url = new URL(base)
  url.searchParams.set('mode', mode)
  url.searchParams.set('team', t)
  await page.goto(url.href)
  await $('#loading').waitFor({ state: 'detached', timeout: 90000 })
  await tick(1, false)
}
const scan = async (group) => {
  const b = $('#shop-cat-' + group)
  await b.tap()
  return $('#armory-grid button').evaluateAll((bs) =>
    bs.map((b) => b.dataset.buy),
  )
}
const shot = async (label) => {
  if (process.env.CAPTURES) {
    await mkdir(process.env.CAPTURES, { recursive: true })
    await tick(1, false)
    await page.screenshot({
      path: process.env.CAPTURES + '/field-' + label + '.png',
    })
  }
}
try {
  await go('match', 'ct')
  await tap('#buy-button')
  for (const [width, height] of [
    [568, 320],
    [667, 375],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    const list = await scan('grenades')
    assert(
      list.includes('fake-flash') &&
        list.includes('incendiary') &&
        !list.includes('molotov'),
    )
    const gear = await scan('equipment')
    assert(
      gear.includes('kit') && gear.includes('vest') && gear.includes('helmet'),
    )
    const fit = await page.evaluate(() => {
      const d = document.getElementById('qasr-buy'),
        r = d.getBoundingClientRect()
      const cats = document.getElementById('armory-tabs'),
        cards = document.getElementById('armory-grid')
      const head = d.querySelector('.qasr-buy-heading').getBoundingClientRect(),
        body = d.querySelector('.armory-body').getBoundingClientRect()
      if (
        head.height > 76 ||
        head.bottom > body.top + 1 ||
        head.width < r.width * 0.96
      )
        return false
      return (
        d.open &&
        r.left >= -1 &&
        r.top >= -1 &&
        r.right <= innerWidth + 1 &&
        r.bottom <= innerHeight + 1 &&
        cats.scrollWidth <= cats.clientWidth + 2 &&
        cards.scrollWidth <= cards.clientWidth + 2
      )
    })
    assert(fit, width + 'px armory must fit viewport')
  }
  await shot('ct-equipment')
  await tap('#buy-helmet')
  await tick(3)
  assert.equal(await $('#match-money').textContent(), '$800')
  await tap('#buy-button')
  await scan('equipment')
  assert(await $('#buy-helmet').isDisabled())
  await tap('#buy-vest')
  await tick(3)
  assert.equal(await $('#match-money').textContent(), '$200')
  assert.match(await $('#gear-status').textContent(), /Ш · Б/)
  await tap('#buy-button')
  await scan('equipment')
  assert(await $('#buy-kit').isDisabled())
  await tap('#buy-close')
  await go('training', 't')
  await tap('#free-armory')
  let util = await scan('grenades')
  assert(util.includes('molotov') && !util.includes('incendiary'))
  await tap('#buy-fake-flash')
  await tick(3)
  await tap('#free-armory')
  await scan('grenades')
  await tap('#buy-smoke')
  await tick(3)
  await tap('#utility-select')
  await tap('[data-utility="fake-flash"]')
  assert.match(await $('#utility-name').textContent(), /Фейк флеш/)
  await tap('#utility-throw')
  await tick(20)
  assert.equal(
    await $('#utility-flash').evaluate((n) =>
      Number(getComputedStyle(n).opacity),
    ),
    0,
  )
  assert.match(await $('#utility-name').textContent(), /Смоук/)
  await tap('#utility-throw')
  await tick(12)
  assert(!(await $('#utility-belt').isVisible()))
  console.log(
    'PASS 3 phone sizes, CT/T category filters, 400+600 round dollars, local belt selection, fake and smoke distinct and consumed.',
  )
  await go('tdm', 'ct')
  const readMarks = () => page.evaluate(() => window.drawnMarks)
  // Spawn opponents begin out of view. In this fixed map walk toward the
  // central lane while the virtual teams move. Track the rendered contacts.
  const starts = await readMarks()
  assert.equal(
    starts.filled.length + starts.rings.length,
    0,
    'no unexplored contact at spawn',
  )
  let seen = null
  await page.keyboard.down('w')
  for (let i = 0; i < 200 && !seen; i++) {
    await tick(3)
    await page.waitForTimeout(20)
    const frame = await readMarks()
    if (frame.filled.length) seen = frame.filled
    if (i === 22) await page.keyboard.up('w')
  }
  await page.keyboard.up('w')
  assert(seen, 'expected a genuine visual enemy contact during TDM')
  await shot('radar-contact')
  const last = await readMarks()
  const session = await page.context().newCDPSession(page)
  for (let i = 0; i < 4; i++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: 510, y: 165, id: 7 }],
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: 180, y: 165, id: 7 }],
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
  }
  await page.waitForTimeout(110)
  await tick(2)
  let rings = []
  for (let i = 0; i < 18 && !rings.length; i++) {
    await page.waitForTimeout(105)
    await tick(1)
    rings = (await readMarks()).rings
  }
  assert(rings.length, 'losing sight renders a hollow last-seen map marker')
  await page.waitForTimeout(125)
  await tick(4)
  const frozen = (await readMarks()).rings
  assert(
    frozen.some((p) => rings.some((q) => p[0] === q[0] && p[1] === q[1])),
    'hidden movement must not move stored ring',
  )
  await shot('radar-last')
  assert.deepEqual(errors, [])
  console.log(
    'PASS genuine TDM radar: no spawn intel, filled visible contact, frozen hollow marker after looking away; page errors 0.',
  )
} finally {
  await browser.close()
}
