import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { hand, sleeve } from '../tools/hands'
import { downloadedGripFits } from '../src/grips'

test('visual uniform sleeve retains wrist-to-elbow rig envelope and fitted cuff', () => {
  const root = new T.Group()
  sleeve(root)
  root.updateMatrixWorld(true)
  const all = new T.Box3().setFromObject(root)
  assert.ok(all.min.y >= -3.1 && all.max.y <= 33.2)
  assert.ok(all.max.x < 7 && all.min.x > -7)
  const fabric = new T.Box3()
  root.traverse(o => {
    if (!(o instanceof T.Mesh)) return
    const m = o.material as T.Material
    if (m.name === 'fabric') fabric.union(new T.Box3().setFromObject(o))
  })
  assert.ok(!fabric.isEmpty())
  assert.ok(fabric.min.y > 7 && fabric.min.y < 9)
  assert.ok(fabric.max.y > 32)
})
test('large imported decorative props retain a farther whole-rig camera framing', () => {
  for (const id of ['p90', 'awp', 'scout', 'm249', 'g3sg1', 'm4a1']) {
    const fit = downloadedGripFits[id]
    assert.ok(fit.framing[2] <= -6.5 && fit.framing[2] >= -13.2, id)
  }
})


test('all first-person glove fingertips retain continuous skinned fabric', () => {
  for (const id of [0, 1, 2]) for (const left of [false, true]) {
    const root = new T.Group()
    root.name = (left ? 'left' : 'right') + id
    hand(root, left, id)
    let gloveParts = 0
    const materialNames = new Set<string>()
    root.traverse(o => {
      if (!(o instanceof T.SkinnedMesh)) return
      gloveParts++
      const m = o.material as T.Material
      materialNames.add(m.name)
      assert.ok(o.geometry.getAttribute('skinWeight').count > 0)
    })
    assert.equal(gloveParts, 10, root.name)
    assert.deepEqual([...materialNames].sort(), ['leather', 'rubber'], root.name)
    assert.equal(root.getObjectByName('digit01')?.type, 'Bone', root.name)
  }
})
