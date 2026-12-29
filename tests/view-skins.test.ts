import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeHeldProp, makeArenaProp } from '../src/view-skins'
import { WEAPONS } from '../src/weapon-catalog'
test('each selectable item has original GLB art or its own bounded screen silhouette', () => {
  const signatures = new Set<string>()
  for (const w of WEAPONS) {
    const p = makeHeldProp(w.visual)
    if (!p) {
      assert.ok(['ak47', 'usp', 'knife-ct'].includes(w.id), w.id)
      continue
    }
    const box = new T.Box3().setFromObject(p.body),
      count = { faces: 0, meshes: 0 }
    p.body.traverse((node) => {
      if (node instanceof T.Mesh) {
        const g = node.geometry as T.BufferGeometry
        const array = g.getAttribute('position').array
        assert.ok(array.every(Number.isFinite), w.id + ' valid vertices')
        count.faces += array.length / 9
        count.meshes++
      }
    })
    assert.ok(
      !box.isEmpty() && count.faces > 15 && count.faces < 7000,
      w.id + ' geometry',
    )
    assert.ok(count.meshes <= 9, w.id + ' bounded draw calls')
    assert.ok(
      p.muzzle[2] < 0 && Math.abs(p.muzzle[2] - box.min.z) < 10,
      w.id + ' muzzle stays ahead',
    )
    const signature = [
      ...box.min.toArray(),
      ...box.max.toArray(),
      count.faces,
    ].join('|')
    assert.ok(!signatures.has(signature), w.id + ' unique outline')
    signatures.add(signature)
    if (w.id === 'dualies')
      assert.ok(p.body.getObjectByName('twin') && box.min.x < -25)
  }
  assert.equal(WEAPONS.length, signatures.size + 3)
})
test('utility replicas own transforms but share material/geometry, including indistinguishable flash and fake', () => {
  const a = makeArenaProp('flash'),
    b = makeArenaProp('fake-flash')
  assert.notEqual(a, b)
  assert.equal(a.name, b.name)
  for (const [i, n] of a.children.entries()) {
    const m = b.children[i] as T.Mesh
    assert.equal((n as T.Mesh).geometry, m.geometry)
    assert.equal((n as T.Mesh).material, m.material)
  }
  for (const kind of [
    'flash',
    'fake-flash',
    'he',
    'smoke',
    'incendiary',
    'molotov',
    'objective',
  ] as const) {
    const item = makeArenaProp(kind)
    assert.ok(
      new T.Box3().setFromObject(item).getSize(new T.Vector3()).length() < 1,
    )
  }
})
