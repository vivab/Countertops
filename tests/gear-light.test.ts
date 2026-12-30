import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { makeHeldProp } from '../src/view-skins'
import { WEAPONS } from '../src/weapon-catalog'

test('all held meshes have complete lighting, normals and finite material coordinates', () => {
  const lighting = JSON.parse(readFileSync('public/gear-ao.json', 'utf8'))
  for (const { visual } of WEAPONS) {
    const { body } = makeHeldProp(visual)!
    const seen = new Set<T.BufferGeometry>()
    body.traverse((o) => {
      if (o instanceof T.Mesh) seen.add(o.geometry)
    })
    const bytes = Buffer.from(lighting[visual], 'base64')
    let count = 0
    for (const g of seen) {
      count += g.attributes.position.count
      assert.equal(
        g.attributes.normal.count,
        g.attributes.position.count,
        visual,
      )
      assert.ok(g.attributes.uv.array.every(Number.isFinite), visual)
    }
    assert.equal(bytes.length, count, visual)
    assert.ok(bytes.some((x) => x < 160) && bytes.some((x) => x > 245), visual)
  }
})
test('original trio keeps articulated parts and the classic grip locations', () => {
  const rifle = makeHeldProp('ak47')!
  assert.deepEqual(rifle.primary, [0, -7, 1.1])
  assert.deepEqual(rifle.support, [0, 0, -26.5])
  for (const name of ['mag', 'bolt', 'trigger']) {
    assert.ok(rifle.body.getObjectByName(name))
    assert.ok(makeHeldProp('usp')!.body.getObjectByName(name))
  }
  assert.ok(rifle.body.getObjectByProperty('name', 'ak47-surface-3'))
  assert.deepEqual(makeHeldProp('knife-ct')!.muzzle, [0, 0, -26])
})
test('locally bundled CC0 sets provide color, OpenGL normals and roughness', () => {
  for (const [folder, names] of [
    ['finishes', ['steel', 'polymer', 'walnut']],
    ['medina', ['cedar', 'limestone', 'cobbles', 'clay', 'rubble']],
  ] as const) {
    const base = 'public/third-party/' + folder
    assert.match(readFileSync(base + '/CREDITS.md', 'utf8'), /CC0/)
    let total = 0
    for (const name of names)
      for (const role of ['color', 'normal', 'rough']) {
        const data = readFileSync(base + '/' + name + '-' + role + '.webp')
        assert.equal(data.toString('ascii', 8, 12), 'WEBP')
        total += data.length
      }
    assert.ok(total < 1050000, folder)
  }
})
test('the cylinder is independent of the frame and both paired slides can recoil separately', () => {
  const r = makeHeldProp('revolver')!.body
  const drum = r.getObjectByName('cylinder')!
  assert.ok(drum && drum.parent === r && r.getObjectByName('barrel'))
  assert.ok(new T.Box3().setFromObject(drum).getSize(new T.Vector3()).z < 7)
  const pair = makeHeldProp('dualies')!.body
  const slide = pair.getObjectByName('bolt')!
  const left = pair.getObjectByName('twin')!.getObjectByName('bolt')!
  left.position.z = 3
  assert.equal(slide.position.z, 0)
})
