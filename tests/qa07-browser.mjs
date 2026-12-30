import { chromium } from 'playwright'
import { WEAPONS } from '../src/weapon-catalog.ts'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import {
  QASR_BOUNDS,
  QASR_NAV_NODES,
  QASR_NAV_EDGES,
  qasrEdgeClear,
  qasrFloorAt,
} from '../src/qasr-layout.ts'

// The exact built game is served locally. Use its own menu, inventory, touch
// joystick, and camera input. Radar coordinates below are read solely from
// visible canvas drawing. The published game needs no testing API, no
// teleports, injected NPCs, inventory seeds, or debug movement controls.
const base = new URL(
  process.env.QASR_URL || 'http://127.0.0.1:4173/Countertops/',
)
const output = process.env.CAPTURES || '/tmp/countertops-07-qa'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/tmp/chromium',
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--no-sandbox',
  ],
})
const page = await browser.newPage({
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
  viewport: { width: 844, height: 390 },
})
page.setDefaultTimeout(18000)
await mkdir(output, { recursive: true })
const errors = [],
  external = [],
  resources = new Map(),
  findings = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('crash', () => errors.push('Chromium page crashed'))
page.on('request', (r) => {
  const url = new URL(r.url())
  if (['http:', 'https:'].includes(url.protocol) && url.origin !== base.origin)
    external.push(url.href)
})
page.on('response', (r) => {
  if (/\.(?:gltf|glb|obj|bin|webp|png|jpg|jpeg|ktx2)(?:\?|$)/i.test(r.url())) {
    resources.set(new URL(r.url()).pathname, r.status())
  }
})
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
  window.cancelAnimationFrame = (id) => cancelled.add(id)
  window.rasterCount = 0
  for (const key of [
    'drawElements',
    'drawArrays',
    'drawElementsInstanced',
    'drawArraysInstanced',
  ]) {
    const proto = WebGL2RenderingContext.prototype,
      native = proto[key]
    proto[key] = function (...args) {
      if (!window.skipIntermediateRaster) {
        window.rasterCount++
        return native.apply(this, args)
      }
    }
  }
  window.qaTick = (n, fast = true) => {
    window.skipIntermediateRaster = fast
    window.rasterCount = 0
    clock ??= performance.now()
    const start = performance.now()
    try {
      for (let i = 0; i < n; i++) {
        clock += 150
        const work = queue
        queue = []
        for (const [id, fn] of work) if (!cancelled.delete(id)) fn(clock)
      }
    } finally {
      window.skipIntermediateRaster = false
    }
    return { draws: window.rasterCount, hostMs: performance.now() - start }
  }
  // Instrument actual minimap painter, not simulation/private bot position.
  // Read the map arrow's transform and colored contact circles already drawn
  // to the screen. Saved enemy information never enters this helper.
  window.qaRadar = { me: null, allies: [], filled: [], rings: [] }
  const C = CanvasRenderingContext2D.prototype
  const wrap = (name, inspect) => {
    const native = C[name]
    C[name] = function (...args) {
      if (this.canvas.id === 'qasr-minimap') inspect(this, args)
      return native.apply(this, args)
    }
  }
  wrap('drawImage', (c) => {
    window.qaRadar = {
      me: null,
      allies: [],
      filled: [],
      rings: [],
      width: c.canvas.width,
      height: c.canvas.height,
    }
  })
  let arc,
    playerPath = false
  wrap('beginPath', () => {
    arc = null
    playerPath = false
  })
  wrap('arc', (_, a) => {
    arc = a.slice(0, 2)
  })
  wrap('moveTo', (_, a) => {
    playerPath = a[0] === 0 && a[1] === -7
  })
  wrap('fill', (c) => {
    if (arc && c.fillStyle === '#6fdcf2') window.qaRadar.allies.push(arc)
    if (arc && c.fillStyle === '#ff4855') window.qaRadar.filled.push(arc)
    if (
      playerPath &&
      (c.fillStyle === '#ffffff' || c.fillStyle === '#9a9a9a')
    ) {
      const t = c.getTransform()
      window.qaRadar.me = {
        x: t.e,
        z: t.f,
        yaw: -Math.atan2(t.b, t.a),
        alive: c.fillStyle === '#ffffff',
      }
    }
  })
  wrap('stroke', (c) => {
    if (arc && c.strokeStyle === '#ff5a63') window.qaRadar.rings.push(arc)
  })
})
const $ = (s) => page.locator(s),
  tap = (s) => $(s).tap(),
  text = (s) => $(s).innerText()
const tick = (n = 1, fast = true) =>
  page.evaluate(([n, f]) => window.qaTick(n, f), [n, fast])
const ready = async () => {
  await $('#loading').waitFor({ state: 'detached', timeout: 90000 })
  await tick(1, false)
}
const recorded = []
const shot = async (n) => {
  const draw = await tick(1, false)
  assert.ok(
    draw.draws > 0 ||
      (await $('#qasr-home').isVisible()) ||
      (await $('#qasr-buy').isVisible()),
    'actual rendered frame: ' + n,
  )
  const path = output + '/' + n + '.png'
  await page.screenshot({ path })
  recorded.push({
    name: n,
    path,
    draws: draw.draws,
    hostMs: Math.round(draw.hostMs),
  })
  console.log('capture', n, draw.draws)
}
const home = async () => {
  await page.goto(base.href)
  await ready()
  assert.ok(await $('#qasr-home').isVisible())
}
const launch = async (mode, team, fromHome = true) => {
  if (fromHome) {
    if (!(await $('#qasr-home').isVisible())) await home()
    await tap('#home-play')
    await tap('#home-' + mode)
    await tap('#home-' + team)
    await tap('#home-confirm-play')
    await tick(1).catch(() => {})
    await page.waitForURL(
      (u) =>
        u.searchParams.get('mode') === mode &&
        u.searchParams.get('team') === team,
    )
  } else {
    const u = new URL(base)
    u.searchParams.set('mode', mode)
    u.searchParams.set('team', team)
    await page.goto(u.href)
  }
  await ready()
  assert.ok(!(await $('#qasr-home').isVisible()))
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const mapNodes = new Map(QASR_NAV_NODES.map((n) => [n.id, n]))
const edges = new Map(QASR_NAV_NODES.map((n) => [n.id, []]))
for (const [a, b] of QASR_NAV_EDGES)
  if (mapNodes.has(a) && mapNodes.has(b)) {
    edges.get(a).push(b)
    edges.get(b).push(a)
  }
function route(from, to) {
  const p = { ...from, y: qasrFloorAt(from.x, from.z) }
  if (qasrEdgeClear(p, to)) return [to]
  const starts = QASR_NAV_NODES.filter((n) => qasrEdgeClear(p, n))
    .sort((a, b) => distance(a, p) - distance(b, p))
    .slice(0, 5)
  const cost = new Map(starts.map((n) => [n.id, distance(n, p)])),
    open = new Set(cost.keys()),
    prev = new Map()
  while (open.size) {
    const cur = [...open].sort((a, b) => cost.get(a) - cost.get(b))[0]
    open.delete(cur)
    if (cur === to.id) {
      const ids = [cur]
      let k = cur
      while (prev.has(k)) {
        k = prev.get(k)
        ids.push(k)
      }
      return ids.reverse().map((id) => mapNodes.get(id))
    }
    const a = mapNodes.get(cur)
    for (const id of edges.get(cur) || []) {
      const n = mapNodes.get(id)
      if (!qasrEdgeClear(a, n)) continue
      const c = cost.get(cur) + distance(a, n)
      if (c < (cost.get(id) ?? Infinity)) {
        cost.set(id, c)
        open.add(id)
        prev.set(id, cur)
      }
    }
  }
  return []
}
const radar = async (wait = true) => {
  if (wait) {
    await page.waitForTimeout(110)
    await tick(1)
  }
  const frame = await page.evaluate(() => window.qaRadar)
  assert.ok(
    frame.me && frame.width && frame.height,
    'public minimap arrow was drawn',
  )
  const b = QASR_BOUNDS,
    w = b.maxX - b.minX,
    h = b.maxZ - b.minZ,
    scale = Math.min((frame.width - 18) / w, (frame.height - 18) / h),
    xOff = (frame.width - w * scale) / 2,
    zOff = (frame.height - h * scale) / 2
  const world = (x, z) => ({
    x: (x - xOff) / scale + b.minX,
    z: (z - zOff) / scale + b.minZ,
  })
  return {
    ...frame,
    me: { ...frame.me, ...world(frame.me.x, frame.me.z) },
    allies: frame.allies.map(([x, z]) => world(x, z)),
    filled: frame.filled.map(([x, z]) => world(x, z)),
  }
}
async function withCDP(fn) {
  const c = await page.context().newCDPSession(page)
  try {
    return await fn(c)
  } finally {
    await c
      .send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      .catch(() => {})
    await c.detach()
  }
}
const touch = (c, type, points) =>
  c.send('Input.dispatchTouchEvent', { type, touchPoints: points })
async function lookAt(target) {
  const gain = Number(await $('#sens').inputValue()) * 0.00022 * 1.75
  await withCDP(async (c) => {
    for (let i = 0; i < 8; i++) {
      const p = (await radar()).me
      const yaw = Math.atan2(-(target.x - p.x), -(target.z - p.z))
      const delta = wrapAngle(yaw - p.yaw)
      if (Math.abs(delta) < 0.07) return
      const move = Math.max(-260, Math.min(260, -delta / gain)),
        start = move > 0 ? 255 : 555
      await touch(c, 'touchStart', [{ x: start, y: 178, id: 6 }])
      await touch(c, 'touchMove', [{ x: start + move, y: 178, id: 6 }])
      await touch(c, 'touchEnd', [])
      await tick(1)
    }
  })
}
async function walkTo(goal, max = 80) {
  let stagnant = 0
  await withCDP(async (c) => {
    const box = await $('#stick').boundingBox()
    assert.ok(box)
    const center = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.5 }
    const r = box.width * 0.34
    let frame = await radar()
    for (let i = 0; i < max; i++) {
      if (!frame.me.alive)
        throw Error('Player eliminated before reaching ' + goal.id)
      if (distance(frame.me, goal) < 1.15) return
      const path = route(frame.me, goal)
      if (!path.length)
        throw Error('No clear graph route from rendered arrow to ' + goal.id)
      const next = path.find((a) => distance(frame.me, a) > 0.95) ?? goal
      const dx = next.x - frame.me.x,
        dz = next.z - frame.me.z,
        d = Math.hypot(dx, dz)
      const yaw = frame.me.yaw,
        cs = Math.cos(yaw),
        sn = Math.sin(yaw)
      const strafe = (dx * cs - dz * sn) / d,
        forward = (dx * sn + dz * cs) / d
      const frames = Math.max(1, Math.min(9, Math.floor(d / (0.15 * 5.2))))
      const factor = d < 1.6 ? 0.66 : 1
      await touch(c, 'touchStart', [{ ...center, id: 1 }])
      await touch(c, 'touchMove', [
        {
          x: center.x + strafe * r * factor,
          y: center.y + forward * r * factor,
          id: 1,
        },
      ])
      await tick(frames)
      await touch(c, 'touchEnd', [])
      const old = frame.me
      frame = await radar()
      stagnant = distance(old, frame.me) < 0.15 ? stagnant + 1 : 0
      if (stagnant >= 5)
        throw Error(
          'Player movement stalled at ' +
            JSON.stringify(old) +
            ' toward ' +
            JSON.stringify(next),
        )
      if (i % 12 === 0)
        console.log(
          'route',
          goal.id,
          frame.me.x.toFixed(2),
          frame.me.z.toFixed(2),
          'next',
          next.id,
        )
    }
    throw Error(
      'Route exceeded frame budget: ' +
        goal.id +
        ' at ' +
        JSON.stringify(frame.me),
    )
  })
}
const menuTests = async () => {
  await home()
  for (const [w, h] of [
    [844, 390],
    [568, 320],
  ]) {
    await page.setViewportSize({ width: w, height: h })
    await tick(1)
    const fit = await page.evaluate(() => {
      const keys = [
        'home-play',
        'home-profile',
        'home-market',
        'home-friends',
        'home-options',
      ]
      return {
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        missing: keys.filter((id) => {
          const el = document.getElementById(id)
          if (!el) return true
          const r = el.getBoundingClientRect()
          return (
            r.width < 12 ||
            r.height < 12 ||
            r.x < 0 ||
            r.right > innerWidth + 1 ||
            r.y < 0 ||
            r.bottom > innerHeight + 1
          )
        }),
      }
    })
    if (fit.overflow || fit.missing.length)
      findings.push('Menu viewport ' + w + ': ' + JSON.stringify(fit))
    await shot('menu-' + w)
    for (const id of ['match', 'tdm', 'training', 'ct', 't'])
      assert.equal(
        await $('#home-' + id).isVisible(),
        false,
        'hidden on main menu: ' + id,
      )
    await tap('#home-play')
    assert.ok(await $('#home-mode-picker').isVisible())
    const modes = await page.locator('#home-mode-picker .qasr-mode').count()
    assert.equal(modes, 3)
    await tap('#home-t')
    await tick(1)
    assert.equal(await $('#home-t').getAttribute('aria-pressed'), 'true')
    await tap('#home-ct')
    await tick(1)
    assert.equal(await $('#home-ct').getAttribute('aria-pressed'), 'true')
    await shot('mode-picker-' + w)
    await tap('#home-mode-back')
    assert.equal(await $('#home-mode-picker').isVisible(), false)
    assert.ok(await $('#qasr-home').isVisible())
  }
  await page.setViewportSize({ width: 844, height: 390 })
  await tap('#home-profile')
  assert.ok(
    await $('#profile-hub').isVisible(),
    'old account hub remains reachable',
  )
  await shot('profile')
  await tap('#hub-close')
  assert.ok(await $('#home-play').isVisible())
  if (await $('#home-friends').count()) {
    await tap('#home-friends')
    assert.ok(await $('#profile-hub').isVisible())
    await shot('friends')
    await tap('#hub-close')
  }
}
async function npcMotion() {
  const initial = await radar()
  assert.ok(initial.allies.length >= 1)
  await tick(12)
  let frame = await radar()
  const changed = frame.allies.some((a) =>
    initial.allies.every((b) => distance(a, b) > 0.3),
  )
  assert.ok(
    changed,
    'during actual TDM, allied contact positions should change',
  )
  const closest = [...frame.allies].sort(
    (a, b) => distance(a, frame.me) - distance(b, frame.me),
  )[0]
  if (closest) await lookAt(closest)
  for (let i = 0; i < 3; i++) {
    await shot('npc-motion-' + i)
    await tick(3)
  }
  console.log('PASS actual team bot positions moved on minimap')
}
const defaultPlan = [
  {
    team: 'ct',
    visits: [
      { id: 'northern-west-road', look: 'waterworks-north' },
      { id: 'canal-hall-mid', look: 'canal-south-exit' },
    ],
  },
  {
    team: 't',
    visits: [
      { id: 'south-tents', look: 'arrival-guesthouse' },
      { id: 'arrival-east-market', look: 'caravan-south-plaza' },
      { id: 'caravan-garden', look: 'caravan-garden-north' },
      { id: 'caravan-hall-mid', look: 'caravan-north-exit' },
    ],
  },
]
const plan = process.env.QA_ROUTE
  ? JSON.parse(process.env.QA_ROUTE)
  : defaultPlan
async function mapRuns() {
  for (const [index, entry] of plan.entries()) {
    await launch('tdm', entry.team, index === 0)
    assert.ok(await $('#qasr-score').isVisible())
    const spawn = await radar()
    assert.equal(
      spawn.filled.length + spawn.rings.length,
      0,
      'hidden enemy intel at first spawn',
    )
    await shot('spawn-' + entry.team)
    if (index === 0) await npcMotion()
    await selectWeaponSlot(2)
    await tick(5)
    for (const visit of entry.visits) {
      const target = mapNodes.get(visit.id)
      assert.ok(target, 'Unknown public waypoint ' + visit.id)
      try {
        await walkTo(target)
        if (visit.look) {
          const toward =
            typeof visit.look === 'string'
              ? mapNodes.get(visit.look)
              : visit.look
          if (toward) await lookAt(toward)
        }
        await selectWeaponSlot(0)
        await tick(5)
        await shot('district-' + visit.id)
        const p = (await radar()).me
        assert.ok(
          distance(p, target) < 2.2,
          'actual player reached district ' + visit.id,
        )
        console.log('PASS district', visit.id, p.x.toFixed(2), p.z.toFixed(2))
        await selectWeaponSlot(2)
        await tick(5)
      } catch (e) {
        findings.push('District ' + visit.id + ': ' + e.message)
        await shot('blocked-' + visit.id).catch(() => {})
        break
      }
    }
  }
}
async function modelRuns() {
  const items = process.env.QA_MODELS
    ? JSON.parse(process.env.QA_MODELS)
    : process.env.QA_ALL_MODELS === '1'
      ? WEAPONS.map((w) => ({
          team: w.team === 't' ? 't' : 'ct',
          category: w.category,
          id: w.id,
        })).sort((a, b) => a.team.localeCompare(b.team))
      : [
          { team: 'ct', category: 'rifles', id: 'm4a1' },
          { team: 'ct', category: 'pistols', id: 'deagle' },
          { team: 'ct', category: 'pistols', id: 'dualies' },
          { team: 'ct', category: 'knives', id: 'knife-ct' },
          { team: 'ct', category: 'snipers', id: 'awp' },
          { team: 't', category: 'rifles', id: 'ak47' },
          { team: 't', category: 'knives', id: 'knife-t' },
        ]
  let team = null
  for (const item of items) {
    if (item.team !== team) {
      team = item.team
      await launch('training', team, false)
    }
    if (item.category === 'knives') {
      await selectWeaponSlot(2)
      await tick(8)
    } else {
      await tap('#free-armory')
      await tap('#shop-cat-' + item.category)
      const button = $('#armory-grid [data-buy="' + item.id + '"]')
      assert.ok(
        await button.isEnabled(),
        item.id + ' available from real armory',
      )
      await tap('#armory-grid [data-buy="' + item.id + '"]')
      await tick(8)
      assert.ok(!(await $('#qasr-buy').isVisible()), item.id + ' selected')
    }
    if (process.env.QA_EXPECT_DOWNLOADED === '1') {
      // Asset URL and actual rendered selection both have to prove a swap;
      // merely prefetching a local GLB does not qualify as imported art.
      const pathname = '/third-party/weapons/' + item.id + '.glb'
      let selected
      for (let i = 0; i < 50; i++) {
        await page.waitForTimeout(100)
        await tick(1)
        selected = await page.evaluate(() => {
          const el = document.querySelector('[data-weapon-art]')
          return el
            ? {
                art: el.getAttribute('data-weapon-art'),
                id:
                  el.getAttribute('data-weapon-id') ||
                  el.getAttribute('data-weapon-asset'),
              }
            : null
        })
        if (
          selected?.art === 'downloaded' &&
          selected?.id === item.id &&
          [...resources].some(
            ([url, status]) =>
              url.endsWith(pathname) && [200, 304].includes(status),
          )
        )
          break
      }
      assert.equal(selected?.art, 'downloaded', item.id + ' imported mesh used')
      assert.ok(
        [...resources].some(
          ([url, status]) =>
            url.endsWith(pathname) && [200, 304].includes(status),
        ),
        item.id + ' local downloaded asset fetched successfully',
      )
      assert.equal(
        selected?.id,
        item.id,
        item.id + ' downloaded marker matches selection',
      )
      console.log('PASS imported asset', item.id, JSON.stringify(selected))
    }
    await shot('model-' + item.id)
    if (item.category === 'rifles' || item.category === 'pistols') {
      const rounds = Number(await text('#rounds'))
      assert.ok(rounds > 0, item.id + ' equipped')
      await tap('#fire')
      await tick(1)
      assert.equal(Number(await text('#rounds')), rounds - 1)
      await tap('#reload')
      await tick(45)
      assert.equal(Number(await text('#rounds')), rounds)
    }
  }
  for (const need of (process.env.QA_ASSET_PATHS || '')
    .split(',')
    .filter(Boolean))
    assert.ok(
      [...resources.entries()].some(
        ([url, status]) => url.includes(need) && [200, 304].includes(status),
      ),
      'missing successful model resource: ' + need,
    )
  const failed = [...resources.entries()].filter(
    ([path, status]) => status >= 400,
  )
  assert.deepEqual(failed, [], 'no failed asset HTTP response')
}
try {
  if (process.env.QA_SKIP_MENU !== '1') await menuTests()
  if (process.env.QA_SKIP_MAP !== '1') await mapRuns()
  if (process.env.QA_SKIP_MODELS !== '1') await modelRuns()
  assert.deepEqual(errors, [], 'no uncaught page JS errors')
  assert.deepEqual(
    external,
    [],
    'no runtime dependencies or external network requests',
  )
  console.log(
    'QA07 summary',
    JSON.stringify({ resources: [...resources], findings }, null, 2),
  )
  if (findings.length) process.exitCode = 2
} catch (e) {
  findings.push(e.message)
  console.error(e)
  await shot('failure').catch(() => {})
  process.exitCode = 1
} finally {
  await writeFile(
    output + '/summary.json',
    JSON.stringify(
      { findings, recorded, errors, external, resources: [...resources] },
      null,
      2,
    ),
  )
  await browser.close()
}

async function selectWeaponSlot(slot) {
  await tap('#weapon-select')
  await tap('#weapon-wheel [data-slot="' + slot + '"]')
}
