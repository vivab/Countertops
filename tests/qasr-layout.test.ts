import assert from 'node:assert/strict'
import { test } from 'node:test'
import R from '@dimforge/rapier3d-compat'
import { Player } from '../src/simulation'
import {
  QASR_BOUNDS,
  QASR_SOLIDS,
  QASR_ZONES,
  QASR_SPAWNS,
  QASR_NAV_NODES,
  QASR_NAV_EDGES,
  qasrFloorAt,
  qasrPointClear,
  qasrEdgeClear,
  qasrLineClear,
} from '../src/qasr-layout'

test('QASR PASS spawns, solid bounds and connected navigation', () => {
  const b = QASR_BOUNDS
  assert.equal(
    new Set(QASR_SOLIDS.map((s) => s.id)).size,
    QASR_SOLIDS.length,
  )
  for (const s of QASR_SOLIDS) {
    assert.ok([s.x, s.z, s.w, s.d, s.h, s.y ?? 0].every(Number.isFinite))
    assert.ok(s.w > 0 && s.d > 0 && s.h > 0 && (s.y ?? 0) >= 0)
    assert.ok(
      s.x - s.w / 2 >= b.minX &&
        s.x + s.w / 2 <= b.maxX &&
        s.z - s.d / 2 >= b.minZ &&
        s.z + s.d / 2 <= b.maxZ,
      s.id,
    )
  }
  const nodes = new Map(QASR_NAV_NODES.map((n) => [n.id, n]))
  assert.equal(nodes.size, QASR_NAV_NODES.length)
  const adj = new Map(QASR_NAV_NODES.map((n) => [n.id, new Set<string>()]))
  for (const n of QASR_NAV_NODES) {
    assert.equal(n.y, qasrFloorAt(n.x, n.z))
    assert.ok(qasrPointClear(n.x, n.z, n.y), n.id)
  }
  for (const [a, b] of QASR_NAV_EDGES) {
    const n0 = nodes.get(a),
      n1 = nodes.get(b)
    assert.ok(n0 && n1 && a !== b)
    assert.ok(
      qasrEdgeClear(n0, n1) && qasrEdgeClear(n1, n0),
      a + ' ↔ ' + b,
    )
    adj.get(a)!.add(b)
    adj.get(b)!.add(a)
  }
  const seen = new Set<string>(),
    queue = ['ct']
  while (queue.length) {
    const n = queue.shift()!
    if (seen.has(n)) continue
    seen.add(n)
    queue.push(...adj.get(n)!)
  }
  assert.equal(seen.size, nodes.size)
  for (const path of [
    [
      'ct',
      'ct-gate',
      'center-north',
      'mid-north',
      'mid-nw',
      'mid-west',
      'mid-sw',
      'mid-south',
      'center-south',
      't-gate',
      't',
    ],
    [
      'ct',
      'north-west-join',
      'b-north-entry',
      'west-north',
      'west-b',
      'west-mid',
      'west-south',
      'west-south-join',
      't-west',
      't',
    ],
    [
      'ct',
      'north-east-join',
      'a-north-entry',
      'east-north',
      'east-a',
      'east-mid',
      'east-south',
      'east-south-join',
      't-east',
      't',
    ],
  ])
    for (let i = 1; i < path.length; i++)
      assert.ok(adj.get(path[i - 1])!.has(path[i]))
  for (const team of ['ct', 't'] as const) {
    const spawns = QASR_SPAWNS[team]
    assert.equal(spawns.length, 5)
    for (const [i, s] of spawns.entries()) {
      assert.equal(s.y, qasrFloorAt(s.x, s.z))
      assert.ok(qasrPointClear(s.x, s.z, s.y))
      assert.ok(qasrEdgeClear(s, nodes.get(team)!))
      for (const other of spawns.slice(i + 1))
        assert.ok(Math.hypot(s.x - other.x, s.z - other.z) > 0.72)
    }
  }
  for (const id of ['a', 'b']) {
    const z = QASR_ZONES.find((v) => v.id === id)!
    const n = nodes.get(id)!
    assert.equal(n.x, z.x)
    assert.equal(n.z, z.z)
    assert.ok(qasrPointClear(n.x, n.z, n.y))
  }
})

test('QASR PASS collision helpers reject the well, walls and abrupt ledges', () => {
  assert.equal(qasrFloorAt(21, -16), 0.72)
  assert.equal(qasrFloorAt(21, -8.5), 0.18)
  assert.equal(qasrFloorAt(21, -23.5), 0.18)
  assert.equal(qasrPointClear(0, 0, 0), false)
  assert.equal(qasrPointClear(31.5, 0, 0), false)
  assert.equal(
    qasrEdgeClear({ x: 26.8, y: 0, z: -16 }, { x: 21, y: 0.72, z: -16 }),
    false,
  )
  assert.equal(
    qasrLineClear({ x: -17, y: 1.6, z: -5 }, { x: -13, y: 1.6, z: -5 }),
    true,
  )
  assert.equal(
    qasrLineClear({ x: -17, y: 3.5, z: -5 }, { x: -13, y: 3.5, z: -5 }),
    false,
  )
  assert.equal(
    qasrLineClear({ x: -3.7, y: 0.8, z: 0 }, { x: 3.7, y: 0.8, z: 0 }),
    false,
  )
})

test('QASR PASS stairs and tunnels support actual Player movement', async () => {
  await R.init()
  function run(start: number, destination: number, x = 21) {
    const world = new R.World({ x: 0, y: -9.81, z: 0 })
    try {
      world.createCollider(
        R.ColliderDesc.cuboid(32, 0.25, 29).setTranslation(0, -0.25, 0),
      )
      for (const s of QASR_SOLIDS)
        world.createCollider(
          R.ColliderDesc.cuboid(s.w / 2, s.h / 2, s.d / 2).setTranslation(
            s.x,
            (s.y ?? 0) + s.h / 2,
            s.z,
          ),
        )
      const p = new Player(world)
      p.body.setTranslation(
        { x, y: qasrFloorAt(x, start) + 0.92, z: start },
        true,
      )
      world.step()
      for (let i = 0; i < 30; i++) {
        p.move(0, 0, 0, 3, false, false)
        world.step()
      }
      for (let i = 0; i < 400; i++) {
        const pos = p.body.translation(),
          dz = destination - pos.z
        if (Math.abs(dz) < 0.12) break
        p.move(
          0,
          Math.sign(dz) * Math.min(1, Math.abs(dz) * 2),
          0,
          3,
          false,
          false,
        )
        world.step()
      }
      for (let i = 0; i < 30; i++) {
        p.move(0, 0, 0, 3, false, false)
        world.step()
      }
      const pos = p.body.translation()
      assert.ok(Math.abs(pos.z - destination) < 0.3, JSON.stringify(pos))
      assert.ok(
        Math.abs(pos.y - (qasrFloorAt(x, destination) + 0.912)) < 0.04,
        JSON.stringify(pos),
      )
      assert.ok(p.ground)
      assert.equal(p.hp, 100)
    } finally {
      world.free()
    }
  }
  run(-6.5, -16)
  run(-16, -6.5)
  run(-25.8, -16)
  run(-16, -25.8)
  for (const x of [-27, 27]) {
    run(-5, 8, x)
    run(8, -5, x)
  }
})
