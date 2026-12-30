import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeHeldProp, makeArenaProp } from '../src/view-skins'
import { WEAPONS } from '../src/weapon-catalog'
test('all 26 selectable items have their own bounded, original 3D screen silhouette', () => {
  const signatures = new Set<string>()
  for (const w of WEAPONS) {
    const p = makeHeldProp(w.visual)
    assert.ok(p, w.id + ' explicit original model; no hidden fallback')
    const box = new T.Box3().setFromObject(p.body),
      count = { faces: 0, meshes: 0 }
    p.body.traverse((node) => {
      if (node instanceof T.Mesh) {
        const g = node.geometry as T.BufferGeometry
        const array = g.getAttribute('position').array
        assert.ok(array.every(Number.isFinite), w.id + ' valid vertices')
        count.faces += (g.index?.count ?? g.getAttribute('position').count) / 3
        count.meshes++
      }
    })
    assert.ok(
      !box.isEmpty() && count.faces > 15 && count.faces <= 12_000,
      w.id + ' geometry',
    )
    assert.ok(count.meshes <= (w.id === 'dualies' ? 12 : 9), w.id + ' bounded draw calls')
    assert.ok(
      p.muzzle[2] < 0 && Math.abs(p.muzzle[2] - box.min.z) < 10,
      w.id + ' muzzle stays ahead',
    )
    // Every primary palm has an authored point on the visible prop. Long
    // art also provides its support marker. Decorative reload points must
    // follow their own named rendered component.
    assert.ok(p.primary && p.primary.every(Number.isFinite), w.id + ' primary palm')
    assert.ok(box.distanceToPoint(new T.Vector3(...p.primary)) <= 2.5, w.id + ' primary envelope')
    if (w.slot === 0) {
      assert.ok(p.support && p.support.every(Number.isFinite), w.id + ' support palm')
      assert.ok(box.distanceToPoint(new T.Vector3(...p.support)) <= 2.5, w.id + ' support envelope')
    }
    const token = p.body.getObjectByName('mag')
    if (token) {
      assert.ok(p.magContact && p.magContact.every(Number.isFinite), w.id + ' cosmetic token contact')
      p.body.updateMatrixWorld(true)
      const contact = token.localToWorld(new T.Vector3(...p.magContact))
      assert.ok(new T.Box3().setFromObject(token).distanceToPoint(contact) <= 2, w.id + ' cosmetic token envelope')
    }
    if (w.id === 'usp') {
      assert.ok(p.body.getObjectByName('sil'), 'appearance variant retained')
      assert.ok(p.muzzleUncovered && p.muzzleUncovered[2] > p.muzzle[2])
    }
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
  assert.equal(WEAPONS.length, signatures.size)
  assert.equal(signatures.size, 26)
})
test('retiring a held original prop cannot dispose another prop instance geometry', () => {
  const a=makeHeldProp('m4')!, b=makeHeldProp('m4')!
  const owned = new Set<T.BufferGeometry>()
  a.body.traverse(node => { if (node instanceof T.Mesh) owned.add(node.geometry) })
  b.body.traverse(node => {
    if (node instanceof T.Mesh) assert.ok(!owned.has(node.geometry))
  })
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
