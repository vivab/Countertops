import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RadarMemory, type RadarContact } from '../src/radar'
const contact = (
  id: number,
  team: 0 | 1,
  x: number,
  z: number,
  visible = false,
  alive = true,
): RadarContact => ({ id, team, x, z, visible, alive })
test('unseen enemy omitted; filled contact becomes a frozen ring and updates only on reacquisition', () => {
  const r = new RadarMemory(),
    read = (c: RadarContact) => r.observe(1, 0, true, [c])
  assert.deepEqual(read(contact(1, 1, 1, 2)), [])
  assert.deepEqual(read(contact(1, 1, 7, 9, true)), [
    { id: 1, x: 7, z: 9, kind: 'enemy' },
  ])
  const hidden = contact(1, 1, 700, 400)
  Object.defineProperties(hidden, {
    x: {
      get() {
        throw Error('hidden x leaked')
      },
    },
    z: {
      get() {
        throw Error('hidden z leaked')
      },
    },
  })
  assert.deepEqual(read(hidden), [{ id: 1, x: 7, z: 9, kind: 'last' }])
  assert.deepEqual(read(contact(1, 1, 8, 2, true)), [
    { id: 1, x: 8, z: 2, kind: 'enemy' },
  ])
})
test('radar clears dead/absent enemies, local death, team/round and explicit restart; allies remain visible', () => {
  const r = new RadarMemory(),
    e = contact(1, 1, 1, 2, true),
    hidden = { ...e, visible: false }
  for (const reset of [
    () => r.observe(1, 0, true, [{ ...e, alive: false }]),
    () => r.observe(1, 0, true, []),
    () => r.observe(1, 0, false, [e]),
    () => r.observe(2, 0, true, [hidden]),
    () => r.observe(1, 1, true, []),
    () => r.reset(),
  ]) {
    r.observe(1, 0, true, [e])
    reset()
    assert.deepEqual(r.observe(1, 0, true, [hidden]), [])
  }
  assert.deepEqual(r.observe(1, 0, false, [contact(2, 0, 9, 10), e]), [
    { id: 2, x: 9, z: 10, kind: 'ally' },
  ])
})
