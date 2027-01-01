import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { WEAPONS } from '../src/weapon-catalog.ts'
import { UTILITY_DEFS } from '../src/utility-catalog.ts'

// Real game menu at mobile sizes: every visible inventory card must decode its
// own original cached image, without loading external models or new WebGL art.
const base = new URL(process.env.QASR_URL || 'http://127.0.0.1:4173/Countertops/')
const out = process.env.CAPTURES || '/tmp/ct-armory-icons-qa'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/tmp/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'],
})
const page = await browser.newPage({
  isMobile: true, hasTouch: true, deviceScaleFactor: 1,
  viewport: { width: 844, height: 390 },
})
page.setDefaultTimeout(18000)
const errors = [], external = [], retired = [], covered = new Set(), screenshots = []
page.on('pageerror', e => errors.push(String(e)))
page.on('request', r => {
  const u = new URL(r.url())
  if (['http:', 'https:'].includes(u.protocol) && u.origin !== base.origin) external.push(u.href)
  if (u.pathname.includes('/third-party/weapons/')) retired.push(u.pathname)
})
await page.addInitScript(() => {
  localStorage.setItem('ct.quality', 'Низкая')
  localStorage.setItem('ct.touch', 'true')
  let id = 0, queue = [], time = 0
  const canceled = new Set()
  window.requestAnimationFrame = fn => { queue.push([++id, fn]); return id }
  window.cancelAnimationFrame = id => canceled.add(id)
  window.iconTick = () => {
    time = Math.max(time + 150, performance.now())
    const callbacks = queue
    queue = []
    for (const [id, fn] of callbacks) if (!canceled.delete(id)) fn(time)
  }
})
try {
  for (const team of ['ct', 't']) {
    const url = new URL(base)
    url.searchParams.set('mode', 'training')
    url.searchParams.set('team', team)
    await page.goto(url.href)
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 90000 })
    await page.evaluate(() => window.iconTick())
    await page.locator('#free-armory').tap()
    await page.locator('#qasr-buy').waitFor({ state: 'visible' })
    for (const [width, height] of [[844, 390], [568, 320]]) {
      await page.setViewportSize({ width, height })
      for (const group of ['rifles', 'pistols', 'smgs', 'snipers', 'shotguns', 'machineguns', 'knives', 'grenades']) {
        await page.locator('#shop-cat-' + group).tap()
        const images = page.locator('#armory-grid .armory-card img')
        assert.ok(await images.count() > 0, team + ' ' + group)
        await page.waitForFunction(() => [...document.querySelectorAll('#armory-grid .armory-card img')].every(
          x => x.complete && x.naturalWidth === 256 && x.naturalHeight === 128), undefined, { polling: 100 })
        for (const data of await images.evaluateAll(nodes => nodes.map(img => ({
          id: img.closest('.armory-card').dataset.buy,
          url: img.src, hidden: img.parentElement.hidden,
          width: img.getBoundingClientRect().width, height: img.getBoundingClientRect().height,
          bottom: img.getBoundingClientRect().bottom,
          nameTop: img.closest('.armory-card').querySelector('.armory-item-name').getBoundingClientRect().top,
          footBottom: img.closest('.armory-card').querySelector('.armory-card-foot').getBoundingClientRect().bottom,
          cardBottom: img.closest('.armory-card').getBoundingClientRect().bottom,
        })))) {
          assert.ok(!data.hidden && data.width > 20 && data.height > 15, data.id)
          assert.ok(data.bottom <= data.nameTop + 1, data.id + ' icon covers item name')
          assert.ok(data.footBottom <= data.cardBottom + 1, data.id + ' card text clipped')
          assert.match(data.url, /\.webp\?art=0121$/)
          covered.add(data.id)
        }
        if (group === 'rifles' || group === 'pistols') {
          const path = `${out}/${team}-${width}-${group}.png`
          await page.screenshot({ path })
          screenshots.push(path)
        }
      }
    }
  }
  const all = [...WEAPONS.map(x => x.id), ...UTILITY_DEFS.map(x => x.id)]
  assert.deepEqual([...covered].sort(), all.sort())
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  assert.deepEqual(retired, [])
  console.log('PASS', covered.size, 'decoded game inventory icons, both teams, 844×390 and 568×320; zero external/retired requests')
} finally {
  await writeFile(out + '/summary.json', JSON.stringify({ covered: [...covered].sort(), errors, external, retired, screenshots }, null, 2))
  await browser.close()
}
