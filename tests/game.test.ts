import { grips } from '../src/grips'
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { Arsenal, Player, step } from '../src/simulation'
import { canReload, requestWeaponAction } from '../src/weapon-action'
before(async () => {
  await R.init()
})
test('600 rpm, 30 bullets, reload cues, reserve', () => {
  const w = new Arsenal()
  w.action = ''
  let count = 0
  const cues: string[] = []
  const tick = () => w.tick(step, (k) => cues.push(k))
  for (let i = 0; i < 180; i++) {
    if (w.fire()) count++
    tick()
  }
  assert.equal(count, 30)
  assert.equal(w.mag.ammo, 0)
  w.reload()
  for (let i = 0; i < 149; i++) tick()
  assert.equal(w.mag.ammo, 0)
  tick()
  assert.equal(w.mag.ammo, 30)
  assert.equal(w.mag.reserve, 60)
  assert.deepEqual(cues, ['out', 'in', 'bolt'])
})
test('switch cancels reload, single shot, spread and recovery', () => {
  const w = new Arsenal()
  w.action = ''
  const before = w.spread(0, 0, true)
  assert.equal(w.fire()?.damage, 36)
  assert.ok(w.spread(0, 0, true) > before)
  assert.ok(w.spread(0, 1, true) < w.spread(0, 0, true))
  assert.ok(w.spread(0, 0, false) > w.spread(5, 0, true))
  w.reload()
  w.switchTo(1)
  for (let i = 0; i < 180; i++) w.tick(step, () => {})
  assert.equal(w.mags[0].ammo, 29)
  assert.equal(w.mags[0].reserve, 90)
  assert.equal(w.fire()?.damage, 34)
  for (let i = 0; i < 60; i++) w.tick(step, () => {})
  assert.equal(w.spread(0, 0, true), before)
})
test('contextual reload/inspect chooses the correct action and preserves ammunition', () => {
  for (const slot of [0, 1, 2]) {
    const w = new Arsenal()
    w.slot = slot
    w.action = ''
    const before = { ...w.mag }
    assert.equal(canReload(w), false)
    requestWeaponAction(w)
    assert.equal(w.action, 'inspect')
    assert.equal(w.duration, [2.5, 1.95, 1.58][slot])
    w.tick(w.duration, () => {})
    assert.equal(w.action, '')
    assert.deepEqual(w.mag, before)

    if (slot !== 2) {
      w.mag.ammo--
      assert.equal(canReload(w), true)
      requestWeaponAction(w)
      assert.equal(w.action, 'reload')
      const reserve = w.mag.reserve
      w.tick(w.gun.reload, () => {})
      assert.equal(w.mag.ammo, w.gun.capacity)
      assert.equal(w.mag.reserve, reserve - 1)

      for (const ammo of [w.gun.capacity - 1, 0]) {
        w.mag.ammo = ammo
        w.mag.reserve = 0
        assert.equal(canReload(w), false)
        requestWeaponAction(w)
        assert.equal(w.action, 'inspect')
        w.tick(w.duration, () => {})
        assert.deepEqual(w.mag, { ammo, reserve: 0 })
      }

      w.mag.reserve = 1
      assert.equal(canReload(w), true)
      requestWeaponAction(w)
      assert.equal(w.action, 'reload')
      w.tick(w.duration, () => {})
      assert.deepEqual(w.mag, { ammo: 1, reserve: 0 })
    }
  }
})
test('contextual control never restarts draw, inspect, reload or other active animation', () => {
  const w = new Arsenal()
  w.mag.ammo--
  for (const action of ['draw', 'inspect', 'reload', 'strike']) {
    w.start(action, 1)
    w.tick(0.1, () => {})
    const duration = w.duration,
      elapsed = w.elapsed
    for (const reload of [true, false]) requestWeaponAction(w, reload)
    assert.equal(w.action, action)
    assert.equal(w.duration, duration)
    assert.equal(w.elapsed, elapsed)
  }
  w.action = ''
  // The optional keyboard inspection shortcut retains its previous behavior.
  requestWeaponAction(w, false)
  assert.equal(w.action, 'inspect')
})
function course() {
  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  const block = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
  ) =>
    world.createCollider(
      R.ColliderDesc.cuboid(w / 2, h / 2, l / 2).setTranslation(x, y, z),
    )
  block(0, -0.25, 0, 50, 0.5, 50)
  const p = new Player(world)
  const move = (x = 0, z = 0, c = false, j = false) => {
    p.move(x, z, 0, 5, c, j)
    world.step()
    return p.body.translation()
  }
  for (let i = 0; i < 10; i++) move()
  return { p, block, world, move }
}
test('capsule height, crouch, jump and landing', () => {
  const { p, world, move } = course()
  assert.ok(p.ground)
  let y = move().y
  assert.ok(Math.abs(y - 0.91) < 0.03)
  for (let i = 0; i < 20; i++) y = move(0, 0, true).y
  assert.ok(Math.abs(y - 0.65) < 0.04)
  for (let i = 0; i < 20; i++) move()
  move(0, 0, false, true)
  for (let i = 0; i < 29; i++) move()
  assert.ok(move().y > 2)
  for (let i = 0; i < 60; i++) move()
  assert.ok(p.ground)
  world.free()
})
test('stairs and sliding along a wall', () => {
  const { block, world, move } = course()
  for (let i = 0; i < 7; i++)
    block(0, (i + 1) * 0.095, 4 - i * 0.3, 4, (i + 1) * 0.19, 0.3)
  block(0, 1, 1.8, 20, 5, 0.1)
  for (let i = 0; i < 75; i++) move(0, -1)
  const pos = move()
  assert.ok(pos.y > 2, JSON.stringify(pos))
  assert.ok(pos.z > 2)
  for (let i = 0; i < 30; i++) move(1, -1)
  assert.ok(move().x > 1)
  world.free()
})
test('fall damage and fixed-step speed', () => {
  const { world, p, move } = course()
  p.body.setTranslation({ x: 0, y: 7, z: 6 }, true)
  for (let i = 0; i < 120; i++) move()
  assert.ok(p.hp < 100 && p.hp > 0)
  for (let i = 0; i < 60; i++) move(1)
  const start = move(1).x
  for (let i = 0; i < 60; i++) move(1)
  assert.ok(Math.abs(p.body.translation().x - start - 5) < 0.01)
  world.free()
})
test('GLB skeleton, headshot, ragdoll and reset', async () => {
  const { Actor } = await import('../src/actors')
  const { Scene, Vector3 } = await import('three')
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const { readFileSync } = await import('node:fs')
  const data = readFileSync('public/kit.glb')
  const scene = (
    await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '')
  ).scene
  scene.traverse((o) => {
    if (o.userData.name) o.name = o.userData.name
  })
  for (const name of [
    'left0',
    'right0',
    'left1',
    'right1',
    'left2',
    'right2',
    'stockHand',
  ]) {
    const hand = scene.getObjectByName(name)!
    assert.ok(hand.getObjectByName('thumb2'))
    for (let i = 0; i < 4; i++)
      assert.ok(hand.getObjectByName('digit' + i + '2'))
  }
  const { world } = course()
  const a = new Actor(
    (name) => scene.getObjectByName(name)!.clone(),
    new Scene(),
    world,
    false,
    0,
    -3,
  )
  // Check pistol and rifle wrists against actual GLB arm end points through a reload.
  const ct = new Actor(
    (name) => scene.getObjectByName(name)!.clone(),
    new Scene(),
    world,
    true,
    2,
    -3,
  )
  for (const actor of [a, ct]) {
    const anchor = grips[actor.weapon]
    for (const t of [0, 0.28, 4, 6.35, 6.75, 7, 7.66, 8]) {
      actor.pose(t, 0.44, 1, 0.4)
      for (const [index, side] of ['L', 'R'].entries()) {
        const wrist = actor
          .node(side + 'Fore')
          .localToWorld(new Vector3(0, -26, 0))
        const hand = actor.hands[index].localToWorld(
          new Vector3().fromArray(index ? anchor.support : anchor.trigger),
        )
        assert.ok(
          wrist.distanceTo(hand) < 0.001,
          'wrist drift on ' + side + ' at ' + t,
        )
      }
    }
    actor.pose(0)
  }
  world.step()
  const hit = world.castRay(
    new R.Ray({ x: 0, y: 1.67, z: 0 }, { x: 0, y: 0, z: -1 }),
    8,
    true,
  )!
  const head = a.parts.find((part) => part.collider === hit.collider)!
  assert.equal(head.zone, 'Голова')
  const height = head.node.getWorldPosition(new Vector3()).y
  a.damage(head, 36, new Vector3(0, 0, -1))
  assert.ok(a.hp <= 0)
  for (let i = 0; i < 100; i++) {
    world.step()
    a.follow()
  }
  assert.ok(head.node.getWorldPosition(new Vector3()).y < height - 0.4)
  a.reset()
  world.step()
  assert.equal(a.hp, 100)
  assert.ok(
    Math.abs(head.node.getWorldPosition(new Vector3()).y - height) < 0.001,
  )
  world.free()
})
test('USP repeats every 15 ticks, knife cuts alternate even after a pause', () => {
  const w = new Arsenal()
  w.slot = 1
  w.action = ''
  const shots = []
  for (let i = 0; i < 60; i++) {
    if (w.fire()) shots.push(i)
    w.tick(step, () => {})
  }
  assert.deepEqual(shots, [0, 15, 30, 45])
  assert.equal(w.mag.ammo, 8)
  w.switchTo(2)
  for (const strike of [0, 1, 2]) {
    for (let i = 0; i < 65; i++) w.tick(step, () => {})
    assert.ok(w.fire(strike === 2))
    assert.equal(w.strike, strike)
  }
})

test('weapon landmarks stay below sight and match landscape reference framing', async () => {
  const { pose } = await import('../src/motion')
  const { Euler, Vector3, PerspectiveCamera } = await import('three')
  const w = new Arsenal()
  w.action = ''
  for (const aspect of [4 / 3, 16 / 9, 844 / 390]) {
    const camera = new PerspectiveCamera(
      Math.max(57, (2 * Math.atan(1 / aspect) * 180) / Math.PI),
      aspect,
      0.01,
      4,
    )
    for (const [slot, tip, referenceX, referenceY] of [
      [0, [0, 5.9, -56], 0.604, 0.559],
      [1, [0, 0.66, -32.55], 0.598, 0.59],
      [2, [0, 0.85, -26], 0.484, 0.591],
    ] as const) {
      w.slot = slot
      const [x, y, z, rx, ry, rz] = pose(w)
      const point = new Vector3(...tip)
        .applyEuler(new Euler(rx, ry, rz, 'YXZ'))
        .add(new Vector3(x, y, z))
        .multiplyScalar(0.01)
        .project(camera)
      assert.ok(point.y < -0.055 && point.y > -0.36)
      // Compare with the uploaded 1280×588 images in normalized screen coordinates.
      const scale = Math.tan((camera.fov * Math.PI) / 360)
      const u =
        0.5 +
        (point.x * 0.5 * aspect * scale) /
          (1280 / 588) /
          Math.tan((57 * Math.PI) / 360)
      const v =
        0.5 - (point.y * 0.5 * scale) / Math.tan((57 * Math.PI) / 360)
      assert.ok(
        Math.abs(u - referenceX) < 0.025 &&
          Math.abs(v - referenceY) < 0.025,
        JSON.stringify({ slot, u, v }),
      )
    }
  }
})

test('ragdoll stays articulated through falls, settles and resets', async () => {
  const { Actor } = await import('../src/actors')
  const { Scene, Vector3, Quaternion } = await import('three')
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const { readFileSync } = await import('node:fs')
  const model = (
    await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync('public/kit.glb')).buffer,
      '',
    )
  ).scene
  model.traverse((o) => {
    if (o.userData.name) o.name = o.userData.name
  })
  const cases = [
    {
      ct: false,
      time: 0,
      walk: 0,
      duck: 0,
      air: 0,
      yaw: 0,
      dir: [0, 0, -1],
    },
    {
      ct: true,
      time: 7,
      walk: 0,
      duck: 0,
      air: 0,
      yaw: 1.3,
      dir: [1, 0, 0],
    },
    {
      ct: false,
      time: 1,
      walk: 1,
      duck: 0.5,
      air: 0,
      yaw: 0.8,
      dir: [0, 0, 1],
    },
    {
      ct: true,
      time: 2,
      walk: 1,
      duck: 0,
      air: 0.8,
      yaw: 2.1,
      dir: [-1, 0, 0],
    },
  ]
  for (const c of cases) {
    const world = new R.World({ x: 0, y: -9.81, z: 0 })
    try {
      world.createCollider(
        R.ColliderDesc.cuboid(10, 0.25, 10).setTranslation(0, -0.25, 0),
      )
      const a = new Actor(
        (name) => model.getObjectByName(name)!.clone(),
        new Scene(),
        world,
        c.ct,
        0,
        0,
      )
      for (let cycle = 0; cycle < 2; cycle++) {
        a.model.rotation.y = c.yaw
        a.model.position.y = c.air * 0.84
        a.pose(c.time, c.walk, 1, c.duck, c.air)
        const body = a.parts.find((p) => p.node.name === 'spine')!
        const direction = new Vector3().fromArray(c.dir)
        a.damage(body, 200, direction)
        a.damage(body, 200, direction)
        assert.equal(world.bodies.len(), 11)
        assert.equal(world.impulseJoints.len(), 10)
        assert.equal(world.colliders.len(), 25)
        assert.ok(a.hands.every((hand) => hand.parent === a.model && hand.visible))
        assert.ok(!a.gun.visible)
        for (let i = 0; i < 240; i++) {
          world.step()
          a.follow()
          assert.ok(
            a.node('spine').quaternion.angleTo(new Quaternion()) < 0.95,
          )
          assert.ok(
            a.node('head').quaternion.angleTo(new Quaternion()) < 0.95,
          )
          for (const p of a.parts) {
            const xyz = p.body!.translation()
            assert.ok([xyz.x, xyz.y, xyz.z].every(Number.isFinite))
          }
        }
        const centers = a.parts.map((p) =>
          new Vector3().copy(p.body!.translation()),
        )
        const extent = Math.max(
          ...centers.flatMap((p) => centers.map((q) => p.distanceTo(q))),
        )
        assert.ok(extent > 1.15, 'ragdoll compacted: ' + extent)
        assert.ok(
          a
            .node('head')
            .getWorldPosition(new Vector3())
            .distanceTo(a.node('hips').getWorldPosition(new Vector3())) >
            0.52,
        )
        assert.ok(centers[2].y < 0.5)
        a.reset()
        world.step()
        assert.equal(a.hp, 100)
        assert.ok(a.hands.every((hand) => hand.parent === a.gun && hand.visible))
        assert.ok(a.gun.visible)
        assert.equal(world.bodies.len(), 0)
        assert.equal(world.impulseJoints.len(), 0)
        assert.equal(world.colliders.len(), 12)
        assert.ok(a.parts.every((p) => p.collider.isEnabled()))
      }
    } finally {
      world.free()
    }
  }
})

test('NPC crouch, takeoff, landing and motion toggle keep ground contact', async () => {
  const { Actor } = await import('../src/actors')
  const { Scene, Vector3, Mesh, Quaternion } = await import('three')
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const { readFileSync } = await import('node:fs')
  const model = (
    await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync('public/kit.glb')).buffer,
      '',
    )
  ).scene
  model.traverse((o) => {
    if (o.userData.name) o.name = o.userData.name
  })
  const sole = (a: InstanceType<typeof Actor>, side: string) => {
    let y = Infinity
    const v = new Vector3()
    a.node(side + 'Boot').traverse((o) => {
      if (!(o instanceof Mesh) || !o.visible) return
      const p = o.geometry.attributes.position
      for (let i = 0; i < p.count; i++)
        y = Math.min(
          y,
          v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).y,
        )
    })
    return y
  }
  const eye = new Vector3(0, 1.6, 6)
  for (const x of [-3, 3])
    for (const moving of [false, true]) {
      const world = new R.World({ x: 0, y: -9.81, z: 0 })
      try {
        world.createCollider(
          R.ColliderDesc.cuboid(100, 0.25, 100).setTranslation(
            0,
            -0.25,
            0,
          ),
        )
        const a = new Actor(
          (name) => model.getObjectByName(name)!.clone(),
          new Scene(),
          world,
          x < 0,
          x,
          0,
        )
        let apex = 0,
          lowestHip = Infinity,
          prep = 100,
          land = 100
        let prev = a.model.position.clone()
        for (let i = 0; i <= 360; i++) {
          const t = i / 60
          a.animate(t, moving && t < 2.88, eye, false)
          const floor = Math.min(sole(a, 'L'), sole(a, 'R'))
          assert.ok(floor > -0.01, 'foot penetration at ' + t)
          if (a.model.position.y < 1e-4)
            assert.ok(floor < 0.015, 'no support at ' + t)
          const hip = a.node('hips').position.y
          lowestHip = Math.min(lowestHip, hip)
          if (i === 144) prep = hip
          if (i === 209) land = hip
          apex = Math.max(apex, a.model.position.y)
          if (i > 0)
            assert.ok(
              prev.distanceTo(a.model.position) < 0.12,
              'NPC teleported at ' + t,
            )
          prev = a.model.position.clone()
        }
        if (moving) {
          assert.ok(apex > 0.7 && apex < 0.9)
          assert.ok(prep < 78 && land < 75)
          assert.ok(
            a.model.position.distanceTo(new Vector3(x, 0, 0)) < 0.02,
          )
        } else {
          assert.equal(apex, 0)
          if (x > 0) assert.ok(lowestHip < 75)
        }
        // Reset and transition to ragdoll at peak jump/crouch.
        a.reset()
        for (let i = 0; i <= 179; i++)
          a.animate(i / 60, moving, eye, false)
        a.damage(
          a.parts.find((p) => p.node.name === 'spine')!,
          200,
          new Vector3(0, 0, -1),
        )
        for (let i = 0; i < 240; i++) {
          world.step()
          a.follow()
          assert.ok(
            a.node('spine').quaternion.angleTo(new Quaternion()) < 0.95,
          )
          assert.ok(
            a.node('head').quaternion.angleTo(new Quaternion()) < 0.95,
          )
        }
        const centers = a.parts.map((p) =>
          new Vector3().copy(p.body!.translation()),
        )
        assert.ok(
          Math.max(
            ...centers.flatMap((p) => centers.map((q) => p.distanceTo(q))),
          ) > 1.15,
        )
        a.reset()
        world.step()
        assert.equal(world.bodies.len(), 0)
        assert.equal(world.impulseJoints.len(), 0)
        assert.equal(world.colliders.len(), 12)
        if (moving) {
          // Re-enabling patrol during the existing preparation window must
          // wait for the next full jump cycle rather than snapping to crouch.
          let firstApex = 0,
            nextApex = 0,
            lastHip = a.node('hips').position.y
          const stopAt = x < 0 ? 64 : 73
          const resumeAt = x < 0 ? 145 : 154
          for (let j = 0; j <= 720; j++) {
            a.animate(j / 60, j < stopAt || j >= resumeAt, eye, false)
            const y = a.model.position.y
            if (j < 360) firstApex = Math.max(firstApex, y)
            else nextApex = Math.max(nextApex, y)
            const hip = a.node('hips').position.y
            if (j > 0)
              assert.ok(
                Math.abs(hip - lastHip) < 8,
                'crouch snapped at ' + j / 60,
              )
            if (j === resumeAt) assert.ok(Math.abs(hip - lastHip) < 3)
            lastHip = hip
          }
          assert.equal(firstApex, 0)
          assert.ok(nextApex > 0.7 && nextApex < 0.9)
        }
      } finally {
        world.free()
      }
    }
})
