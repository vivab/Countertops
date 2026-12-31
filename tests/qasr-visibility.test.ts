import test from 'node:test'
import assert from 'node:assert/strict'
import { hiddenByBuilding } from '../src/qasr-visibility'
import { QASR_SPAWNS, qasrLineClear, QASR_NAV_NODES } from '../src/qasr-layout'

test('a corner, an elevated eye and a visible weapon keep the operator in the draw list', () => {
  const wall = {
    kind: 'wall' as const,
    id: 'arch-side',
    x: 0,
    z: 0,
    w: 4,
    d: 0.5,
    h: 3,
  }
  const eye = { x: 0, y: 1.62, z: 6 },
    feet = { x: 0, y: 0, z: -6 }
  assert.ok(hiddenByBuilding(eye, feet, [wall]))
  assert.ok(hiddenByBuilding({ ...eye, z: -6 }, { ...feet, z: 6 }, [wall]))
  assert.ok(!hiddenByBuilding(eye, { ...feet, x: 3 }, [wall]))
  assert.ok(!hiddenByBuilding({ ...eye, y: 5 }, feet, [wall]))
  assert.ok(!hiddenByBuilding(eye, { ...feet, z: 1 }, [wall]))
  assert.ok(!hiddenByBuilding(eye, feet, [{ ...wall, h: 1.5 }]))
})

test('covered avatars have no visible box corner on Qasr routes', () => {
  let hidden = 0
  for (const from of [
    QASR_SPAWNS.t[0],
    QASR_SPAWNS.ct[0],
    ...QASR_NAV_NODES.slice(0, 7),
  ]) {
    const eye = { ...from, y: from.y + 1.6 }
    for (const p of QASR_NAV_NODES.filter((_, i) => !(i % 4))) {
      if (!hiddenByBuilding(eye, p)) continue
      hidden++
      for (const dx of [-1.35, 1.35])
        for (const dz of [-1.35, 1.35])
          for (const dy of [0, 2.14]) {
            assert.ok(
              !qasrLineClear(eye, { x: p.x + dx, y: p.y + dy, z: p.z + dz }),
              p.id,
            )
          }
    }
  }
  assert.ok(hidden > 20)
})
