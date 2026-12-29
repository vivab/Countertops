import { test } from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { Player } from '../src/simulation'
test('assisted jump increases height but cannot retrigger midair or ignore the ceiling', async () => {
  await R.init()
  function apex(boost: boolean, ceiling?: number) {
    const world = new R.World({ x: 0, y: -9.81, z: 0 })
    try {
      world.createCollider(
        R.ColliderDesc.cuboid(5, 0.25, 12).setTranslation(0, -0.25, 4),
      )
      if (ceiling !== undefined)
        world.createCollider(
          R.ColliderDesc.cuboid(5, 0.2, 12).setTranslation(0, ceiling + 0.2, 4),
        )
      const p = new Player(world)
      const tick = (jump = false) => {
        p.move(0, 0, 0, 5, false, jump, boost)
        world.step()
        return p.body.translation().y
      }
      for (let i = 0; i < 20; i++) tick()
      assert.equal(p.ground, true)
      const base = p.body.translation().y
      let peak = base
      for (let i = 0; i < 100; i++) {
        peak = Math.max(peak, tick(i === 0 || i === 12))
      }
      assert.equal(p.ground, true)
      return peak - base
    } finally {
      world.free()
    }
  }
  const ordinary = apex(false),
    assisted = apex(true)
  assert.ok(ordinary > 1 && ordinary < 1.4)
  assert.ok(assisted > ordinary + 0.65 && assisted < 2.4)
  assert.ok(apex(true, 2.4) < 0.65)
})
