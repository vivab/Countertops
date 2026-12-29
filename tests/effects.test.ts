import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { Effects } from '../src/effects'

// The texture generator needs only these canvas calls. No WebGL renderer is
// constructed here; scene and physics state use the real production classes.
const canvasStub = () => ({
  width: 0,
  height: 0,
  getContext: () => ({
    createRadialGradient: () => ({ addColorStop() {} }),
    fillRect() {},
  }),
})

await R.init()
test('reset clears all effect pools and reuses their original physics resources', () => {
  const previous = globalThis.document
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: canvasStub },
  })
  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  try {
    const scene = new T.Scene()
    const fx = new Effects(scene, world)
    const camera = new T.PerspectiveCamera()
    camera.updateMatrixWorld(true)
    const count = [
      world.bodies.len(),
      world.colliders.len(),
      scene.children.length,
    ]
    for (let round = 0; round < 20; round++) {
      fx.eject(camera)
      fx.burst(new T.Vector3(0, 1, 1), 'wood', new T.Vector3(0, 1, 0))
      world.step()
      fx.update(1 / 60)
      assert.equal(
        fx.shells.filter((s) => s.body.isEnabled() && s.mesh.visible).length,
        1,
      )
      assert.equal(
        fx.dust.filter((p) => p.life > 0 && p.mesh.visible).length,
        8,
      )
      assert.equal(fx.marks.filter((m) => m.visible).length, 1)

      fx.reset()
      assert.ok(
        fx.shells.every(
          (s) => s.life === 0 && !s.mesh.visible && !s.body.isEnabled(),
        ),
      )
      assert.ok(fx.dust.every((p) => p.life === 0 && !p.mesh.visible))
      assert.ok(fx.marks.every((m) => !m.visible))
      world.step()
      fx.update(0.25)
      assert.ok(fx.shells.every((s) => !s.mesh.visible && !s.body.isEnabled()))
      assert.ok(fx.dust.every((p) => !p.mesh.visible))
      assert.deepEqual(
        [world.bodies.len(), world.colliders.len(), scene.children.length],
        count,
      )
    }
  } finally {
    world.free()
    if (previous === undefined) Reflect.deleteProperty(globalThis, 'document')
    else
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: previous,
      })
  }
})
