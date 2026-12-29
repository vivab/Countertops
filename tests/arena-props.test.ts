import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeArenaProp, type ArenaPropKind } from '../src/arena-props'

const kinds: ArenaPropKind[] = [
  'flash',
  'he',
  'smoke',
  'molotov',
  'incendiary',
  'objective',
]
const rgbSignature = (texture: T.Texture) => {
  const d = (texture as T.DataTexture).image.data as Uint8Array
  return [...d.subarray(0, 512)].join('.')
}
test('original premium game art remains bounded, smooth and inexpensive', () => {
  const geometrySignatures = new Set<string>(),
    paintSignatures = new Set<string>()
  for (const kind of kinds) {
    const item = makeArenaProp(kind)
    assert.equal(item.name, 'arena-' + kind)
    const box = new T.Box3().setFromObject(item),
      size = box.getSize(new T.Vector3())
    const body = item.getObjectByName('arena-paint') as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >
    assert.ok(body && body.material.map, kind + ' original painted surface')
    paintSignatures.add(rgbSignature(body.material.map!))
    assert.ok(
      size.length() < (kind === 'objective' ? 0.72 : 0.42),
      kind + ' existing rig bounds',
    )
    assert.ok(
      kind === 'objective'
        ? size.y > 0.14 && size.y < 0.2
        : size.y > 0.19 && size.y < 0.36,
      kind + ' hand-fit height',
    )
    assert.ok(item.children.length <= 5, kind + ' budget draw calls')
    let tris = 0
    for (const node of item.children) {
      const mesh = node as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
      assert.ok(mesh.isMesh)
      assert.equal(
        mesh.material.flatShading,
        false,
        kind + ' no faceted cartoon shading',
      )
      const pos = mesh.geometry.getAttribute('position'),
        normal = mesh.geometry.getAttribute('normal'),
        uv = mesh.geometry.getAttribute('uv')
      assert.equal(pos.count, normal.count)
      assert.equal(pos.count, uv.count)
      assert.ok(
        pos.array.every(Number.isFinite) &&
          normal.array.every(Number.isFinite) &&
          uv.array.every(Number.isFinite),
      )
      tris += pos.count / 3
    }
    assert.ok(tris >= 500 && tris < 4000, kind + ' smooth low-cost art')
    const sig = [...box.min.toArray(), ...box.max.toArray(), tris].join('/')
    assert.ok(!geometrySignatures.has(sig), kind + ' distinct silhouette')
    geometrySignatures.add(sig)
  }
  assert.equal(geometrySignatures.size, kinds.length)
  assert.equal(paintSignatures.size, kinds.length)
})
test('real/fake flash share exact cloned visual and immutable geometry cache', () => {
  const f = makeArenaProp('flash'),
    d = makeArenaProp('fake-flash')
  assert.notStrictEqual(f, d)
  assert.equal(f.name, d.name)
  assert.equal(f.children.length, d.children.length)
  for (const [i, node] of f.children.entries()) {
    const a = node as T.Mesh,
      b = d.children[i] as T.Mesh
    assert.notStrictEqual(a, b)
    assert.strictEqual(a.geometry, b.geometry)
    assert.strictEqual(a.material, b.material)
    assert.deepEqual(a.position, b.position)
    assert.deepEqual(a.quaternion.toArray(), b.quaternion.toArray())
    assert.deepEqual(a.scale, b.scale)
  }
  f.scale.set(44, 44, 44)
  f.position.set(1, 2, 3)
  assert.deepEqual(d.position.toArray(), [0, 0, 0])
  assert.deepEqual(d.scale.toArray(), [1, 1, 1])
  assert.deepEqual(makeArenaProp('flash').scale.toArray(), [1, 1, 1])
})
