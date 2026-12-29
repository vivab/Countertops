import test from 'node:test'
import assert from 'node:assert/strict'
import { ShadowCadence } from '../src/shadow-cadence'

test('quality controls only world shadow refresh frequency', () => {
  for (const [quality, expected] of [
    [0, 0],
    [1, 30],
    [2, 60],
  ]) {
    const cadence = new ShadowCadence()
    assert.equal(
      Array.from({ length: 60 }, () => cadence.next(quality)).filter(Boolean)
        .length,
      expected,
    )
  }
})

test('reset and medium first render never reuse a stale or unallocated shadow map', () => {
  const cadence = new ShadowCadence()
  assert.equal(cadence.next(1), true)
  assert.equal(cadence.next(1), false)
  assert.equal(cadence.next(1), true)
  cadence.reset()
  assert.equal(cadence.next(1), true)
  assert.equal(cadence.next(1), false)
  cadence.next(0)
  cadence.reset()
  assert.equal(cadence.next(1), true)
})
