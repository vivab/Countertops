import test from 'node:test'
import assert from 'node:assert/strict'
import { Arsenal, step } from '../src/simulation'
import R from '@dimforge/rapier3d-compat'
import * as T from 'three'
import { shotRays, spreadRays } from '../src/ballistics'
import { WEAPONS } from '../src/weapon-catalog'
import { punch, slideTravel } from '../src/paired-motion'
const advance = (w: Arsenal, frames: number) => {
  for (let j = 0; j < frames; j++) w.tick(step, () => {})
}
test('either team can equip the classic AK and hold the slower USP or staggered pair', () => {
  const w = new Arsenal()
  for (const team of [0, 1] as const) {
    for (const id of ['ak47', 'usp', 'dualies']) {
      assert.ok(w.equipWeapon(id, team))
      assert.equal(w.gun.mode, 'auto')
      assert.equal(w.gun.interval > 0.1, id !== 'ak47')
    }
  }
})
test('fixed-tick AK burst climbs and sweeps, then settles', () => {
  const w = new Arsenal()
  w.action = ''
  const rest = w.spread(0, 0, true)
  const trace = []
  for (let n = 0; n < 30; n++) {
    const r = w.recoil
    const px = Math.tan(r.pitch) * 10,
      py = Math.tan(r.yaw) * 10
    trace.push([px, py])
    assert.ok(w.fire())
    advance(w, 6)
    assert.ok(r.pitch <= 0.218 && r.cameraPitch > 0 && r.cameraPitch < r.pitch)
  }
  assert.ok(trace[0][0] === 0 && trace[9][0] > 1.5)
  assert.ok(
    Math.min(...trace.map((v) => v[1])) < -0.18 &&
      Math.max(...trace.map((v) => v[1])) > 0.48,
  )
  assert.ok(w.spread(0, 0, true) > rest * 40)
  advance(w, 60)
  assert.ok(w.recoil.pitch < 0.001 && Math.abs(w.recoil.yaw) < 0.001)
  assert.equal(w.spread(0, 0, true), rest)
  w.switchTo(1)
  assert.equal(w.recoil.cameraPitch, 0)
})
test('all guns produce finite distinct recoil and retain first shot accuracy after rest', () => {
  const w = new Arsenal(),
    profiles = new Set<string>()
  for (const g of WEAPONS) {
    w.equipWeapon(g.id, g.team === 't' ? 1 : 0)
    advance(w, 30)
    const rest = w.spread(0, 0, true)
    const shot = w.fire()!
    if (g.mode === 'melee') {
      assert.equal(w.recoil.pitch, 0)
      assert.equal(rest, 0)
      continue
    }
    const hot = w.spread(0, 0, true)
    assert.ok(Number.isFinite(hot) && hot > rest && shot.pitch > 0, g.id)
    assert.ok(w.spread(4, 0, true) > hot && w.spread(0, 1, true) < hot)
    profiles.add([hot, shot.pitch, shot.yaw].join('/'))
    advance(w, 80)
    assert.equal(w.spread(0, 0, true), rest)
  }
  assert.equal(profiles.size, 24)
})
test('a shell covers separate sectors; all samples remain within the indicated cone', () => {
  for (const g of WEAPONS) {
    const hits: number[][] = []
    spreadRays(
      0.01,
      g.pellets,
      g.pelletSpread,
      (x, y) => hits.push([x, y]),
      () => 0.61,
    )
    assert.equal(hits.length, g.pellets)
    assert.ok(hits.every(([x, y]) => Math.hypot(x, y) <= 0.01 + g.pelletSpread))
    if (g.pellets > 1)
      assert.ok(hits.some(([x]) => x > 0.014) && hits.some(([x]) => x < -0.014))
  }
})
test('paired slides and wrists use individual clocks; no jitter after recovery', () => {
  const w = new Arsenal()
  w.equipWeapon('dualies', 0)
  advance(w, 30)
  w.fire()
  advance(w, 2)
  assert.ok(punch(w.sinceRight) > 0.97 && slideTravel(w.sinceRight) > 0.8)
  assert.equal(punch(w.sinceLeft), 0)
  advance(w, 7)
  w.fire()
  advance(w, 2)
  assert.equal(slideTravel(w.sinceRight), 0)
  assert.ok(punch(w.sinceRight) < 0.04 && punch(w.sinceLeft) > 0.97)
  advance(w, 20)
  assert.equal(punch(w.sinceLeft), 0)
})

test('shot rays agree with YXZ camera rotation at arbitrary player angles', () => {
  const shot = {
    pitchOffset: 0.12,
    yawOffset: -0.035,
    pellets: 1,
    pelletSpread: 0,
  }
  const angle = 0.3 * 2 * Math.PI,
    radius = Math.sqrt(0.3) * 0.07
  for (const [pitch, yaw] of [
    [-0.68, 1.52],
    [0.72, -1.12],
    [1.44, 0.37],
    [0.18, Math.PI],
  ]) {
    const expected = new T.Vector3(
      radius * Math.cos(angle),
      radius * Math.sin(angle),
      -1,
    )
      .normalize()
      .applyEuler(
        new T.Euler(Math.min(1.5, pitch + 0.12), yaw - 0.035, 0, 'YXZ'),
      )
    shotRays(
      shot,
      pitch,
      yaw,
      0.07,
      (x, y, z) => {
        assert.ok(expected.distanceTo(new T.Vector3(x, y, z)) < 1e-12)
      },
      () => 0.3,
    )
  }
})
test('actual AK hit pattern at ten metres, control with input, and recovery', async () => {
  await R.init()
  const world = new R.World({ x: 0, y: 0, z: 0 })
  try {
    world.createCollider(
      R.ColliderDesc.cuboid(6, 5, 0.05).setTranslation(0, 0, -10.05),
    )
    world.step()
    const hit = (
      shot: NonNullable<ReturnType<Arsenal['fire']>>,
      inputPitch: number,
      inputYaw: number,
      error: number,
      random: () => number,
    ) => {
      const impacts: R.Vector[] = []
      shotRays(
        shot,
        inputPitch,
        inputYaw,
        error,
        (x, y, z) => {
          const ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x, y, z })
          const result = world.castRayAndGetNormal(ray, shot.reach, true)
          assert.ok(result)
          impacts.push(ray.pointAt(result.timeOfImpact))
        },
        random,
      )
      return impacts
    }
    const burst = (compensate: boolean) => {
      let seed = 23
      function draw() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return seed / 4294967296
      }
      const w = new Arsenal()
      w.action = ''
      const trace: R.Vector[] = []
      for (let i = 0; i < 30; i++) {
        const error = w.spread(0, 0, true)
        const pitch = compensate ? -w.recoil.pitch : 0,
          yaw = compensate ? -w.recoil.yaw : 0
        const shot = w.fire()!
        trace.push(...hit(shot, pitch, yaw, error, draw))
        advance(w, 6)
      }
      w.reload()
      advance(w, 156)
      const error = w.spread(0, 0, true)
      const [recovered] = hit(w.fire()!, 0, 0, error, draw)
      assert.ok(Math.hypot(recovered.x, recovered.y) < 0.011)
      return trace
    }
    const raw = burst(false),
      controlled = burst(true)
    assert.equal(raw.length, 30)
    assert.ok(Math.hypot(raw[0].x, raw[0].y) < 0.011)
    assert.deepEqual(raw[0], controlled[0])
    assert.ok(raw[1].y > 0.19 && raw[1].y < 0.41)
    const xs = raw.map((p) => p.x)
    assert.ok(Math.max(...xs) - Math.min(...xs) > 1)
    assert.ok(raw.slice(15).every((p) => p.y > 1.3))
    assert.ok(controlled.every((p) => Math.hypot(p.x, p.y) < 0.612))
    // Pulling the view down can counter climb, but not remove dispersion.
    assert.ok(controlled.slice(10).some((p) => Math.hypot(p.x, p.y) > 0.39))
    const shell = new Arsenal()
    shell.equipWeapon('spas', 0)
    advance(shell, 30)
    const pellets = hit(shell.fire()!, 0, 0, 0.001, () => 0.5)
    assert.equal(pellets.length, 7)
    assert.ok(
      pellets.some((p) => p.x < -0.33) && pellets.some((p) => p.x > 0.33),
    )
  } finally {
    world.free()
  }
})
