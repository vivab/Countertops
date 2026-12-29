import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { readFileSync } from 'node:fs'
import R from '@dimforge/rapier3d-compat'
import { QasrBots, findQasrPath, type QasrPoint } from '../src/qasr-bots'
import {
  QASR_SPAWNS,
  QASR_ZONES,
  QASR_SOLIDS,
  qasrEdgeClear,
  qasrFloorAt,
  qasrPointClear,
} from '../src/qasr-layout'
import type { Kit } from '../src/models'

let make: Kit
before(async () => {
  await R.init()
  const kit = (
    await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync('public/kit.glb')).buffer,
      '',
    )
  ).scene
  kit.traverse((o) => {
    if (o.userData.name) o.name = o.userData.name
  })
  make = (name) => kit.getObjectByName(name)!.clone()
})
const distance = (a: QasrPoint, b: QasrPoint) =>
  Math.hypot(a.x - b.x, a.z - b.z)

test('QASR waypoint paths reach both objectives without crossing geometry', () => {
  for (const spawn of [...QASR_SPAWNS.ct, ...QASR_SPAWNS.t]) {
    for (const zone of QASR_ZONES.filter(
      (z) => z.id === 'a' || z.id === 'b',
    )) {
      const to = { x: zone.x, y: qasrFloorAt(zone.x, zone.z), z: zone.z }
      const path = findQasrPath(spawn, to, 17)
      assert.ok(path.length, 'no path to ' + zone.id)
      let from: QasrPoint = spawn
      for (const p of path) {
        assert.ok(qasrEdgeClear(from, p), 'blocked edge to ' + zone.id)
        from = p
      }
      assert.ok(distance(from, to) < 2, 'objective not reachable')
    }
  }
})

test('QASR has nine navigable bots, bounded tags and clean round resets', () => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  world.createCollider(
    R.ColliderDesc.cuboid(100, 0.25, 100).setTranslation(0, -0.25, 0),
  )
  for (const solid of QASR_SOLIDS)
    world.createCollider(
      R.ColliderDesc.cuboid(
        solid.w / 2,
        solid.h / 2,
        solid.d / 2,
      ).setTranslation(solid.x, (solid.y ?? 0) + solid.h / 2, solid.z),
    )
  const baseline = world.colliders.len()
  const bots = new QasrBots(make, new T.Scene(), world)
  try {
    bots.reset(0, 1)
    assert.equal(bots.bots.length, 9)
    assert.equal(bots.alive(0), 4)
    assert.equal(bots.alive(1), 5)
    assert.equal(world.colliders.len(), baseline + 108)
    let tags = 0
    const player = {
      team: 0 as const,
      alive: false,
      position: new T.Vector3(),
      onTag: () => {
        tags++
      },
    }
    const initial = bots.bots.map((b) => b.position.clone())
    for (let i = 0; i < 60; i++) {
      bots.update(1 / 60, player, {
        phase: 'buy',
        round: 1,
        objective: null,
      })
      world.step()
    }
    assert.equal(tags, 0)
    assert.ok(
      bots.bots.every((b, i) => distance(b.position, initial[i]) < 0.001),
    )
    const travelByBot = initial.map(() => 0)
    for (let i = 0; i < 1200; i++) {
      const old = bots.bots.map((b) => b.position.clone())
      bots.update(1 / 60, player, {
        phase: 'live',
        round: 1,
        objective: null,
      })
      world.step()
      for (const [j, b] of bots.bots.entries()) {
        if (!b.alive) continue
        assert.ok(distance(b.position, old[j]) < 0.08, 'bot teleported')
        assert.ok(
          qasrPointClear(b.position.x, b.position.z, b.position.y, 0.36),
          'bot entered wall',
        )
        assert.ok(
          Math.abs(
            b.position.y - qasrFloorAt(b.position.x, b.position.z),
          ) < 0.001,
          'bot floor mismatch',
        )
        travelByBot[j] = Math.max(
          travelByBot[j],
          distance(b.position, initial[j]),
        )
      }
    }
    assert.ok(
      travelByBot.every((d) => d > 5),
      'bots did not navigate: ' + travelByBot,
    )
    // Restore nine actors, including all sensors removed from ragdolls.
    bots.reset(0, 2)
    assert.equal(world.bodies.len(), 0)
    assert.equal(world.impulseJoints.len(), 0)
    assert.equal(world.colliders.len(), baseline + 108)
    const b = bots.bots[0]
    b.actor.damage(b.actor.parts[1], 200, new T.Vector3(1, 0, 0))
    assert.ok(!b.alive)
    assert.equal(bots.alive(b.team), 3)
    bots.reset(1, 3)
    assert.equal(bots.bots.length, 9)
    assert.equal(bots.alive(0), 5)
    assert.equal(bots.alive(1), 4)
    assert.equal(world.bodies.len(), 0)
    assert.equal(world.impulseJoints.len(), 0)
    assert.equal(world.colliders.len(), baseline + 108)
  } finally {
    bots.dispose()
    assert.equal(world.colliders.len(), baseline)
    world.free()
  }
})

test('virtual player cannot walk through a living bot; hit sensors and reset survive', async () => {
  const { Player } = await import('../src/simulation')
  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  world.createCollider(
    R.ColliderDesc.cuboid(100, 0.25, 100).setTranslation(0, -0.25, 0),
  )
  const player = new Player(world),
    baseline = world.colliders.len()
  const bots = new QasrBots(make, new T.Scene(), world)
  try {
    bots.reset(0, 1)
    const bot = bots.bots[0],
      start = { x: bot.position.x, y: 0.92, z: bot.position.z + 2 }
    player.body.setTranslation(start, true)
    world.step()
    const tick = (x: number, z: number) => {
      player.move(x, z, 0, 3, false, false)
      const p = player.body.translation()
      bots.update(
        1 / 60,
        {
          team: 0,
          position: { x: p.x, y: p.y - 0.9, z: p.z },
          alive: true,
          onTag: () => {},
        },
        { phase: 'buy', round: 1, objective: null },
      )
      world.step()
      return player.body.translation()
    }
    let min = Infinity
    for (let i = 0; i < 100; i++)
      min = Math.min(min, distance(tick(0, -1), bot.position))
    assert.ok(
      min > 0.6 && player.body.translation().z > bot.position.z,
      'player penetrated living bot',
    )
    assert.ok(bot.actor.bodyCollider?.isEnabled())
    const ray = world.castRayAndGetNormal(
      new R.Ray(
        { x: bot.position.x, y: 1.3, z: bot.position.z + 2 },
        { x: 0, y: 0, z: -1 },
      ),
      6,
      true,
      undefined,
      undefined,
      player.capsule,
      undefined,
      (c) => c.isSensor(),
    )
    assert.ok(
      ray && bot.actor.parts.some((p) => p.collider === ray.collider),
      'solid capsule hid hit sensors',
    )
    for (let i = 0; i < 40; i++) tick(1, 0)
    for (let i = 0; i < 70; i++) tick(0, -1)
    assert.ok(
      player.body.translation().z < bot.position.z - 0.7,
      'player could not walk around bot',
    )
    bot.actor.damage(bot.actor.parts[1], 200, new T.Vector3(1, 0, 0))
    assert.equal(bot.actor.bodyCollider?.isEnabled(), false)
    player.body.setTranslation(start, true)
    player.vx = player.vy = player.vz = 0
    world.step()
    min = Infinity
    for (let i = 0; i < 100; i++)
      min = Math.min(min, distance(tick(0, -1), bot.position))
    assert.ok(
      min < 0.2 && player.body.translation().z < bot.position.z - 0.7,
      'invisible obstacle after elimination',
    )
    bots.reset(0, 2)
    world.step()
    assert.ok(bot.actor.bodyCollider?.isEnabled())
    assert.equal(world.colliders.len(), baseline + 108)
    assert.equal(world.bodies.len(), 1)
    assert.equal(world.impulseJoints.len(), 0)
  } finally {
    bots.dispose()
    assert.equal(world.colliders.len(), baseline)
    world.free()
  }
})
