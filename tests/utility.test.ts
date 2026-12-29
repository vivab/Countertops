import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {
  UtilityWorld,
  UTILITY_DEFS,
  utilityById,
  isUtilityId,
  type UtilityTarget,
  type UtilityId,
} from '../src/utility'
const P = (x: number, y: number, z: number) => ({ x, y, z })
const down = P(0, -1, 0),
  origin = P(0, 0.45, 0)
const step = (u: UtilityWorld, n: number, targets: UtilityTarget[] = []) => {
  for (let i = 0; i < Math.round(n * 60); i++) u.tick(1 / 60, targets)
}
const wall = {
  floorAt: () => 0,
  lineClear: (a: { x: number }, b: { x: number }) =>
    !(Math.min(a.x, b.x) < 0.8 && Math.max(a.x, b.x) >= 0.8),
}
test('utility catalog uses round dollars, exact fake label and faction restrictions', () => {
  assert.deepEqual(
    UTILITY_DEFS.map((x) => x.id),
    ['flash', 'he', 'smoke', 'molotov', 'incendiary', 'fake-flash'],
  )
  assert.equal(utilityById('fake-flash')?.name, 'Фейк флеш')
  assert.equal(utilityById('molotov')?.team, 't')
  assert.equal(utilityById('incendiary')?.team, 'ct')
  assert.equal(
    UTILITY_DEFS.every((x) => Number.isSafeInteger(x.price) && x.price > 0),
    true,
  )
  assert.equal(isUtilityId('__proto__'), false)
})
test('real and fake flash have identical visible meshes/materials and flight until the flash resolves', () => {
  const s1 = new T.Scene(),
    s2 = new T.Scene(),
    u1 = new UtilityWorld(s1),
    u2 = new UtilityWorld(s2)
  u1.throwItem('flash', P(0, 1.5, 0), P(0, 0.1, 1))
  u2.throwItem('fake-flash', P(0, 1.5, 0), P(0, 0.1, 1))
  step(u1, 0.5)
  step(u2, 0.5)
  const a = s1.children[0],
    b = s2.children[0]
  assert.deepEqual(a.position.toArray(), b.position.toArray())
  assert.deepEqual(a.rotation.toArray(), b.rotation.toArray())
  assert.equal(a.children.length, b.children.length)
  a.children.forEach((v, i) => {
    const left = v as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
    const right = b.children[i] as typeof left
    assert.strictEqual(left.geometry, right.geometry)
    assert.strictEqual(left.material, right.material)
    assert.deepEqual(left.position.toArray(), right.position.toArray())
  })
  const marks: string[] = []
  const target = {
    id: 'player',
    alive: true,
    position: P(0, 1, 7),
    onFlash: () => marks.push('flash'),
    onDamage: () => marks.push('damage'),
  }
  step(u2, 4, [target])
  assert.deepEqual(marks, [])
  assert.equal(u2.flashLevel, 0)
  assert.equal(s2.children.length, 0)
  assert.equal(u2.blocksSight(P(0, 1, 0), P(0, 1, 10)), false)
  u1.dispose()
  u2.dispose()
})
test('HE resolves once: damage falls with distance, respects static wall and dead targets', () => {
  const u = new UtilityWorld(new T.Scene(), wall),
    hits: Record<string, number[]> = {}
  const target = (id: string, x: number, alive = true): UtilityTarget => ({
    id,
    alive,
    position: P(x, 1, 0),
    onDamage: (amount, owner, kind) => {
      assert.equal(owner, 12)
      assert.equal(kind, 'he')
      ;(hits[id] ??= []).push(amount)
    },
  })
  u.throwItem('he', origin, down, 12)
  step(u, 2, [
    target('near', 0),
    target('far', -2),
    target('behind', 1.1),
    target('outside', -9),
    target('dead', -0.5, false),
  ])
  assert.deepEqual(Object.keys(hits).sort(), ['far', 'near'])
  assert.equal(hits.near.length, 1)
  assert.equal(hits.far.length, 1)
  assert.ok(hits.near[0] > hits.far[0])
  assert.equal(u.hasActive, false)
  u.dispose()
})
test('flash is temporary, does not hit through a wall and is removable on respawn', () => {
  const u = new UtilityWorld(new T.Scene(), wall),
    list: (string | number)[] = []
  const player = {
    id: 'player',
    position: P(0, 1, 0),
    alive: true,
    onFlash: (seconds: number) => list.push(seconds),
  }
  u.throwItem('flash', origin, down)
  step(u, 1.25, [
    player,
    {
      id: 5,
      position: P(1.2, 1, 0),
      alive: true,
      onFlash: () => list.push('hidden'),
    },
  ])
  assert.equal(list.length, 1)
  assert.ok(typeof list[0] === 'number' && list[0] > 0)
  assert.ok(u.flashLevel > 0 && u.flashLevel <= 0.63)
  u.clearPlayerFlash()
  assert.equal(u.flashLevel, 0)
  u.clear()
  u.throwItem('flash', origin, down)
  step(u, 4, [player])
  assert.equal(u.flashLevel, 0)
  u.dispose()
})
test('smoke occludes line segments, endpoints inside sphere, and flash; expires entirely', () => {
  const s = new T.Scene(),
    u = new UtilityWorld(s)
  u.throwItem('smoke', origin, down)
  step(u, 1.7)
  assert.equal(u.blocksSight(P(-3, 1, 0), P(3, 1, 0)), true)
  assert.equal(u.blocksSight(P(0, 1, 0), P(3, 1, 0)), true)
  assert.equal(u.blocksSight(P(-3, 5, 0), P(3, 5, 0)), false)
  assert.equal(u.blocksSight(P(-6, 1, 0), P(-5, 1, 0)), false)
  u.throwItem('flash', origin, down)
  let flashed = false
  step(u, 1.5, [
    {
      id: 'player',
      position: P(0, 1, 0.5),
      alive: true,
      onFlash: () => {
        flashed = true
      },
    },
  ])
  assert.equal(flashed, false)
  assert.equal(u.flashLevel, 0)
  step(u, 8.5)
  assert.equal(u.blocksSight(P(-3, 1, 0), P(3, 1, 0)), false)
  assert.equal(s.children.length, 0)
  u.dispose()
})
test('both fire items create a temporary bounded area, not damage through walls or after expiry', () => {
  for (const type of ['molotov', 'incendiary'] as const) {
    const u = new UtilityWorld(new T.Scene(), wall),
      counts: Record<string, number> = {}
    const target = (
      id: string,
      p: { x: number; y: number; z: number },
    ): UtilityTarget => ({
      id,
      alive: true,
      position: p,
      onDamage: (n, who, kind) => {
        assert.ok(n > 0)
        assert.equal(who, 'player')
        assert.equal(kind, type)
        counts[id] = (counts[id] || 0) + 1
      },
    })
    const ts = [
      target('inside', P(0, 1, 0)),
      target('wall', P(0.9, 1, 0)),
      target('far', P(0, 1, 4)),
      target('high', P(0, 6, 0)),
    ]
    u.throwItem(type, origin, down)
    step(u, 6, ts)
    assert.deepEqual(Object.keys(counts), ['inside'])
    assert.ok(counts.inside >= 2)
    const n = counts.inside
    step(u, 2, ts)
    assert.equal(counts.inside, n)
    assert.equal(u.hasActive, false)
    u.dispose()
  }
})
test('wall collision prevents moving projectiles through solids despite a long tick; round reset removes every field', () => {
  const s = new T.Scene(),
    u = new UtilityWorld(s, wall)
  u.throwItem('he', P(0, 1, 0), P(1, 0.15, 0))
  for (let i = 0; i < 3; i++) {
    u.tick(0.25)
    assert.ok(s.children[0].position.x < 0.8)
  }
  u.clear()
  assert.equal(s.children.length, 0)
  u.throwItem('smoke', origin, down)
  step(u, 1.7)
  assert.equal(u.hasActive, true)
  u.clear()
  assert.equal(u.hasActive, false)
  assert.equal(u.blocksSight(P(-2, 1, 0), P(2, 1, 0)), false)
  assert.equal(s.children.length, 0)
  u.dispose()
})
test('invalid inputs, disabled instance and scene capacity never accept a charge', () => {
  const s = new T.Scene(),
    u = new UtilityWorld(s)
  assert.equal(u.throwItem('unknown' as UtilityId, origin, down), false)
  assert.equal(u.throwItem('flash', P(NaN, 0, 0), down), false)
  assert.equal(u.throwItem('flash', origin, P(0, 0, 0)), false)
  for (let i = 0; i < 20; i++)
    assert.equal(u.throwItem('fake-flash', origin, down), true)
  assert.equal(u.throwItem('flash', origin, down), false)
  u.dispose()
  assert.equal(s.children.length, 0)
  assert.equal(u.throwItem('flash', origin, down), false)
})
