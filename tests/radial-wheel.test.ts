import test from 'node:test'
import assert from 'node:assert/strict'
import { wheelSectorAt } from '../src/radial-wheel'

test('all displayed sector centers select their own item, clockwise from top', () => {
  for (const count of [1, 2, 3, 4, 5, 6]) {
    const size = 280
    for (let i = 0; i < count; i++) {
      const angle = (i * Math.PI * 2) / count
      assert.equal(
        wheelSectorAt(
          Math.sin(angle) * size * 0.335,
          -Math.cos(angle) * size * 0.335,
          size,
          count,
        ),
        i,
      )
    }
  }
})
test('center dead zone, off-wheel release and invalid input cancel', () => {
  for (const n of [1, 3, 6]) {
    assert.equal(wheelSectorAt(0, 0, 280, n), null)
    assert.equal(wheelSectorAt(10, -10, 280, n), null)
    assert.equal(wheelSectorAt(200, 0, 280, n), null)
  }
  assert.equal(wheelSectorAt(NaN, 0, 280, 3), null)
  assert.equal(wheelSectorAt(0, -90, 0, 3), null)
  assert.equal(wheelSectorAt(0, -90, 280, 0), null)
})
test('sector wrap is stable on either side of the top and scales to small phones', () => {
  for (const size of [200, 286, 300]) {
    assert.equal(wheelSectorAt(-1, -size * 0.3, size, 6), 0)
    assert.equal(wheelSectorAt(1, -size * 0.3, size, 6), 0)
    assert.equal(wheelSectorAt(size * 0.3, 0, size, 3), 1)
    assert.equal(wheelSectorAt(-size * 0.3, 0, size, 3), 2)
  }
})
