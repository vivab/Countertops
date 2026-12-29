import test from 'node:test'
import assert from 'node:assert/strict'
import { downloadedGripFits, grips } from '../src/grips'
import { WEAPONS } from '../src/weapon-catalog'
test('each imported art entry has an individually bounded first-person hand fit', () => {
  assert.deepEqual(
    Object.keys(downloadedGripFits).sort(),
    WEAPONS.map((x) => x.id).sort(),
  )
  for (const w of WEAPONS) {
    const fit = downloadedGripFits[w.id]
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
test('key handmade corrections target visually observed grip offset in imported artwork', () => {
  assert.ok(downloadedGripFits.famas.right[2] > 5)
  assert.ok(downloadedGripFits.p90.right[2] > 3)
  assert.ok(downloadedGripFits.p250.right[1] < -2)
  assert.ok(downloadedGripFits.dualies.right[1] < -2)
  assert.ok(downloadedGripFits.m4a1.left[1] > 1.5)
  assert.ok(downloadedGripFits.awp.left[1] > 1)
  assert.ok(downloadedGripFits.scout.left[1] < -2)
  assert.ok(downloadedGripFits.m249.left[2] > 8)
})
