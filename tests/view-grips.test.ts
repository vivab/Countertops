import test from 'node:test'
import assert from 'node:assert/strict'
import { originalGripFits, grips } from '../src/grips'
import { WEAPONS } from '../src/weapon-catalog'
test('each original art entry has an individually bounded first-person hand fit', () => {
  assert.deepEqual(
    Object.keys(originalGripFits).sort(),
    WEAPONS.map((x) => x.id).sort(),
  )
  for (const w of WEAPONS) {
    const fit = originalGripFits[w.id]
    for (const delta of [
      fit.right,
      fit.left,
      fit.rightTilt,
      fit.leftTilt,
      fit.framing,
    ]) {
      assert.equal(delta.length, 3, w.id)
      assert.ok(delta.every(Number.isFinite), w.id)
    }
    assert.ok(
      fit.right.every((x) => Math.abs(x) <= 7) &&
        fit.left.every((x) => Math.abs(x) <= 14),
      w.id,
    )
    assert.ok(
      fit.rightScale.every((x) => x >= 0.8 && x <= 1.12) &&
        fit.leftScale.every((x) => x >= 0.8 && x <= 1.12),
      w.id,
    )
    assert.ok(
      fit.rightTilt.every((x) => Math.abs(x) < 0.4) &&
        fit.leftTilt.every((x) => Math.abs(x) < 0.4),
      w.id,
    )
  }
  // Existing shared rig anchors and third-person visuals remain unchanged.
  assert.deepEqual(grips[0].right, [0, -7, 1.1])
  assert.deepEqual(grips[1].right, [0, -7, 1])
  assert.deepEqual(grips[2].right, [0, 0, 0])
})
test('all palm offsets are neutral; authored art anchors lead contact', () => {
  for (const w of WEAPONS) {
    const fit = originalGripFits[w.id]
    assert.deepEqual(fit.right, [0, 0, 0], w.id)
    assert.deepEqual(fit.left, [0, 0, 0], w.id)
    assert.ok(fit.framing[2] <= 0, w.id)
  }
})
