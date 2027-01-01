import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { foreEnds, palmFits } from '../src/grip-contacts'
import { HandPose } from '../src/hand-pose'
import { pose } from '../src/motion'
import { Arsenal } from '../src/simulation'
import { readyPose, viewElbow } from '../src/view-framing'
import { WEAPONS } from '../src/weapon-catalog'
import { hand, stockHand } from '../tools/hands'
import { eagleHand } from '../tools/mitts'

const firearms = WEAPONS.filter((g) => g.slot !== 2)
const point = (joint: T.Object3D) => joint.getWorldPosition(new T.Vector3())
const tips = (h: HandPose) => h.digits.map((chain) => point(chain[3]))

function relaxed(left: boolean) {
  const root = new T.Group()
  hand(root, left, 2)
  return new HandPose(root)
}

function verifyMitt(root: T.Group) {
  const meshes: T.SkinnedMesh[] = []
  root.traverse((o) => {
    if (o instanceof T.SkinnedMesh) meshes.push(o)
  })
  assert.equal(meshes.length, 4)
  assert.deepEqual(meshes.map((m) => (m.material as T.Material).name).sort(), [
    'leather',
    'nail',
    'rubber',
    'skin',
  ])
  const skeleton = meshes[0].skeleton
  assert.equal(skeleton.bones.length, 20)
  for (const name of ['digit0', 'digit1', 'digit2', 'digit3', 'thumb']) {
    for (let i = 0; i < 4; i++) {
      const joint = skeleton.getBoneByName(name + i)
      assert.ok(joint, name + i)
      if (i) assert.equal(joint.parent, skeleton.getBoneByName(name + (i - 1)))
    }
  }
  for (const mesh of meshes) {
    assert.equal(mesh.skeleton, skeleton)
    const { position, skinWeight, skinIndex } = mesh.geometry.attributes
    assert.ok(
      position.count > 0 &&
        skinWeight.count === position.count &&
        skinIndex.count === position.count,
    )
    const covered = new Set<T.Bone>()
    for (let i = 0; i < position.count; i++) {
      let sum = 0
      for (let j = 0; j < 4; j++) {
        const w = skinWeight.getComponent(i, j)
        assert.ok(w >= 0 && w <= 1)
        if (w > 0) {
          const bone = skeleton.bones[skinIndex.getComponent(i, j)]
          assert.ok(bone)
          covered.add(bone)
        }
        sum += w
      }
      assert.ok(Math.abs(sum - 1) < 1e-6)
      assert.ok(
        Number.isFinite(mesh.getVertexPosition(i, new T.Vector3()).lengthSq()),
      )
    }
    // Each finish covers all five digits, including nails on the last joint.
    for (const prefix of ['digit0', 'digit1', 'digit2', 'digit3', 'thumb'])
      assert.ok(
        [...covered].some((b) => b.name.startsWith(prefix)),
        prefix,
      )
  }
}

test('first-person fingers share one skeleton with valid weights on every finish', () => {
  for (const left of [false, true]) {
    const open = new T.Group(),
      pistol = new T.Group()
    hand(open, left, 2)
    eagleHand(pistol, left)
    verifyMitt(open)
    verifyMitt(pistol)
  }
})

test('the shotgun stock grip keeps the same finger skeleton and finishes', () => {
  const stock = new T.Group()
  stockHand(stock)
  verifyMitt(stock)
})

test('a neutral hand closes around the knife shaft without stretching any finger and can reopen', () => {
  const h = relaxed(false)
  h.knifeSocket()
  const open = tips(h)
  const lengths = h.digits.map((chain) =>
    chain.slice(1).map((j) => j.position.length()),
  )
  for (const weight of [0, 0.25, 0.5, 0.75, 1]) {
    h.gripKnife(weight)
    for (const [f, chain] of h.digits.entries())
      for (let j = 0; j < 3; j++)
        assert.ok(
          Math.abs(
            point(chain[j]).distanceTo(point(chain[j + 1])) - lengths[f][j],
          ) < 1e-6,
        )
  }
  const closed = tips(h)
  for (const [i, p] of closed.entries()) {
    assert.ok(p.distanceTo(open[i]) > 4)
    if (i === 4) continue
    // Distal joint centres lie outside the handle, between guard and pommel.
    const radius = Math.hypot(p.x, p.y)
    assert.ok(radius > 1.8 && radius < 3 && Math.abs(p.z) < 5)
    if (i) assert.ok(p.z - closed[i - 1].z > 1.4)
  }
  // Sample the deformed glove, not just the joints. Every digit should
  // graze the handle (roughly 1.4 cm radius) without entering its core.
  h.palm.updateMatrixWorld(true)
  const contact = new Map<string, number>()
  const vertex = new T.Vector3()
  h.palm.traverse((o) => {
    if (!(o instanceof T.SkinnedMesh)) return
    const { position, skinIndex } = o.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const digit = o.skeleton.bones[skinIndex.getX(i)].name.slice(0, -1)
      o.getVertexPosition(i, vertex).applyMatrix4(o.matrixWorld)
      const radius = Math.hypot(vertex.x, vertex.y)
      contact.set(digit, Math.min(contact.get(digit) ?? Infinity, radius))
    }
  })
  assert.equal(contact.size, 5)
  for (const [digit, distance] of contact)
    assert.ok(distance > 1.3 && distance < 1.65, digit)
  h.gripKnife(0)
  tips(h).forEach((p, i) => assert.ok(p.distanceTo(open[i]) < 1e-6))
})

test('support fingers and opposing thumb contact every fore-end after a release or a weapon change', () => {
  const h = relaxed(true)
  for (const { id } of firearms.filter((g) => g.slot === 0)) {
    const [width, base, z] = foreEnds[id]
    h.support(id, 0, 0)
    const grip = tips(h)
    for (const [i, p] of grip.slice(0, 4).entries()) {
      assert.ok(p.x > width && p.x < width + 1 && p.y > base[i], id)
      assert.ok(Math.abs(p.z - z - (i - 1.5) * 2) < 1, id)
    }
    assert.ok(grip[4].x < -width, id)
    h.support(id, 1, 0)
    assert.ok(tips(h)[1].distanceTo(grip[1]) > 1, id)
    h.support(id, 0, 1)
    h.support(id, 0, 0)
    tips(h).forEach((p, i) => assert.ok(p.distanceTo(grip[i]) < 1e-6, id))
  }
})

test('all 25 firearms have distinct camera poses and return to them after every clip', () => {
  const w = new Arsenal()
  const camera = new Set<string>()
  for (const { id, team } of firearms) {
    assert.ok(w.equipWeapon(id, team === 't' ? 1 : 0))
    const ready = readyPose(id)
    assert.ok(ready && ready.every(Number.isFinite), id)
    assert.ok(palmFits[id]?.every(Number.isFinite), id)
    for (const left of [true, false])
      assert.ok(viewElbow(id, left)?.every(Number.isFinite), id)
    camera.add(ready.join(','))
    for (const action of ['draw', 'inspect', 'reload']) {
      w.start(action, 1)
      w.elapsed = 1
      assert.deepEqual(pose(w), ready, id + ' ' + action)
    }
  }
  assert.equal(camera.size, 25)
})
