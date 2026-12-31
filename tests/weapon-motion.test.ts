import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { Arsenal, step, type Player } from '../src/simulation'
import { View, type Kit } from '../src/models'
import { makeHeldProp } from '../src/view-skins'
import { WEAPONS } from '../src/weapon-catalog'

// Exercise the real GLB, skeleton, pivot transforms and motion code without
// a GPU. Only the canvas used to paint two material maps is stubbed.
let make: Kit
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
before(async () => {
  const data = Uint8Array.from(readFileSync('public/kit.glb'))
  const { scene } = await new GLTFLoader().parseAsync(data.buffer, '')
  scene.traverse((o) => {
    if (o.userData.name) o.name = o.userData.name
  })
  make = (name) => clone(scene.children.find((o) => o.name === name)!)
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => ({
        getContext: () => ({
          createRadialGradient: () => ({ addColorStop() {} }),
          createImageData: (w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
          }),
          putImageData() {},
          fillRect() {},
        }),
      }),
      getElementById: () => null,
    },
  })
})
after(() => {
  if (originalDocument)
    Object.defineProperty(globalThis, 'document', originalDocument)
  else Reflect.deleteProperty(globalThis, 'document')
})
function rig(id: string) {
  const view = new View(make),
    w = new Arsenal()
  assert.ok(w.equipWeapon(id, 0))
  const p = {
    ground: true,
    land: 0,
    speed: 0,
    duck: 0,
    phase: 0,
    vy: 0,
  } as Player
  let time = 0
  const cues: string[] = []
  const update = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      w.tick(step, (name) => cues.push(name))
      time += step
    }
    view.update(w, p, time, 0)
  }
  update(30)
  const model = view.rig.getObjectByName(id)!
  assert.ok(model)
  return { view, w, update, model, cues }
}

test('all four shotguns have a swept neck and no hanging grip under the firing palm', () => {
  const group = WEAPONS.filter((g) => g.category === 'shotguns')
  assert.equal(group.length, 4)
  for (const g of group) {
    const prop = makeHeldProp(g.id)!
    assert.equal(prop.stockGrip, true)
    assert.deepEqual(prop.primary, [0, -2.4, 5])
    const v = new T.Vector3()
    let top = -Infinity,
      bottom = Infinity
    prop.body.updateMatrixWorld(true)
    prop.body.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const points = o.geometry.attributes.position
      for (let i = 0; i < points.count; i++) {
        v.fromBufferAttribute(points, i).applyMatrix4(o.matrixWorld)
        if (v.z < -0.4 || v.z > 7) continue
        top = Math.max(top, v.y)
        bottom = Math.min(bottom, v.y)
      }
    })
    assert.ok(top > -0.5 && bottom > -5.8 && bottom < -3, g.id + ' wrist')
    assert.equal(
      !!prop.body.getObjectByName('pump'),
      ['spas', 'nova'].includes(g.id),
    )
    assert.equal(!!prop.body.getObjectByName('barrels'), g.id === 'sawedoff')
    assert.equal(prop.body.getObjectByName('mag'), undefined)
  }
})
test('right palm stays on the stock, left follows the pump and returns without snapping', () => {
  const { w, model, view, update } = rig('nova')
  const stockHand = view.rig.getObjectByName('stockHand')!
  const pump = model.getObjectByName('pump')!
  const left = view.pieces[0].l
  assert.ok(stockHand.visible && !view.pieces[0].r.visible)
  const initial = left.position.clone(),
    right = stockHand.position.clone()
  w.fire()
  update(18)
  assert.ok(pump.position.z > 5)
  assert.ok(Math.abs(left.position.z - initial.z - pump.position.z) < 1e-6)
  assert.deepEqual(stockHand.position, right)
  update(16)
  assert.deepEqual(left.position, initial)
  assert.equal(pump.position.z, 0)
  w.switchTo(1)
  update(30)
  assert.equal(stockHand.visible, false)
  assert.equal(view.pieces[1].r.visible, true)
})
test('two barrels hinge with the support hand and return flush after a reload', () => {
  const { w, model, view, update } = rig('sawedoff')
  const hinge = model.getObjectByName('barrels')!
  const hand = view.pieces[0].l
  const before = hand.position.clone()
  const atHinge = () =>
    hand.position
      .clone()
      .sub(hinge.position)
      .applyQuaternion(hinge.quaternion.clone().invert())
  const local = atHinge()
  assert.equal(w.mag.ammo, 2)
  w.fire()
  update(50)
  w.fire()
  w.reload()
  update(45)
  assert.ok(hinge.rotation.x < -0.5)
  assert.ok(atHinge().distanceTo(local) < 1e-6)
  update(60)
  assert.equal(hinge.rotation.x, 0)
  assert.ok(hand.position.distanceTo(before) < 1e-6)
  assert.equal(w.mag.ammo, 2)
})
test('a paired shot moves one slide and places the muzzle effect at the matching wrist', () => {
  const { w, model, view, update } = rig('dualies')
  const right = model.getObjectByName('lead')!,
    left = model.getObjectByName('twin')!
  const slide = (obj: T.Object3D) => obj.getObjectByName('bolt')!.position.z
  const first = right.position.clone(),
    other = left.position.clone()
  assert.ok(w.fire())
  update(2)
  assert.ok(slide(right) > 2 && slide(left) === 0)
  assert.ok(view.flare.visible && view.flash.position.x > 0)
  assert.ok(
    right.position.distanceTo(first) > 1 &&
      left.position.distanceTo(other) < 0.05,
  )
  update(7)
  assert.ok(w.fire())
  update(2)
  assert.ok(slide(left) > 2 && slide(right) === 0)
  assert.ok(view.flare.visible && view.flash.position.x < 0)
  update(15)
  assert.equal(view.flare.visible, false)
  // Interrupt a one-wrist close-up in the same frame and recover under fire.
  w.start('inspect', w.gun.inspect)
  update(36)
  const focus = right.position.clone(),
    rotation = right.quaternion.clone()
  w.fire()
  update(0)
  assert.ok(right.position.distanceTo(focus) < 0.01)
  assert.ok(right.quaternion.angleTo(rotation) < 0.001)
  update(24)
  assert.ok(right.position.distanceTo(first) < 0.62)
})
test('paired reload has two distinct magazine paths, locks and audio, and can be interrupted', () => {
  const { w, model, update, cues } = rig('dualies')
  const right = model.getObjectByName('lead')!,
    left = model.getObjectByName('twin')!
  const mag = (obj: T.Object3D) => obj.getObjectByName('mag')!
  const slide = (obj: T.Object3D) => obj.getObjectByName('bolt')!.position.z
  w.mag.ammo = 2
  w.fire()
  update(9)
  assert.equal(slide(right), 3)
  assert.equal(slide(left), 0)
  w.fire()
  update(10)
  assert.equal(slide(left), 3)
  w.reload()
  update(28)
  assert.ok(mag(right).position.y < mag(left).position.y - 8)
  assert.deepEqual(cues, ['out'])
  w.switchTo(2)
  update(30)
  w.switchTo(1)
  update(30)
  assert.equal(w.mag.ammo, 0)
  assert.equal(mag(right).position.y, mag(left).position.y)
  cues.length = 0
  w.reload()
  update(86)
  assert.equal(slide(right), 0)
  assert.equal(slide(left), 3)
  assert.ok(!mag(right).visible && mag(left).visible)
  update(60)
  assert.deepEqual(cues, ['out', 'out', 'in', 'bolt', 'in', 'bolt'])
  assert.ok(mag(right).visible && mag(left).visible)
  assert.equal(slide(left), 0)
  assert.deepEqual(w.mag, { ammo: 24, reserve: 24 })
})

test('the previous impulse decays continuously across the next AK trigger tick', () => {
  const { w, view, update } = rig('ak47')
  const idle = view.rig.position.clone()
  for (let n = 0; n < 12; n++) {
    const before = view.rig.position.clone(),
      rotation = view.rig.quaternion.clone()
    assert.ok(w.fire())
    update(0)
    assert.ok(view.rig.position.distanceTo(before) < 0.0008)
    assert.ok(view.rig.quaternion.angleTo(rotation) < 0.0017)
    update(2)
    assert.ok(view.rig.position.z - idle.z > 0.008)
    assert.ok(view.rig.position.z - idle.z < 0.013)
    update(4)
  }
  update(30)
  assert.ok(Math.abs(view.rig.position.z - idle.z) < 1e-6)
})
test('tubular feed count, visible shells, sound and reserve follow each other across slot switches', () => {
  for (const id of ['nova', 'spas', 'xm1014']) {
    const { w, model, update, cues } = rig(id)
    const cap = w.gun.capacity
    const hull = model.getObjectByName('shell-feed')!
    assert.ok(hull && !hull.visible)
    w.mag.ammo = cap - 4
    w.mag.reserve = 3
    w.reload()
    update(Math.round((w.duration * 0.26) / step))
    assert.ok(hull.visible)
    assert.equal(w.mag.ammo, cap - 4)
    update(Math.round((w.duration * 0.17) / step))
    assert.deepEqual(cues, ['in'])
    assert.deepEqual(w.mag, { ammo: cap - 3, reserve: 2 })
    w.switchTo(1)
    update(30)
    w.switchTo(0)
    update(30)
    assert.deepEqual(w.mag, { ammo: cap - 3, reserve: 2 })
    assert.ok(!hull.visible)
    w.reload()
    // Simulate skipping an entire clip and ensure each insert is counted once.
    w.tick(w.duration, (n) => cues.push(n))
    update(1)
    assert.deepEqual(cues, ['in', 'in', 'in'])
    assert.deepEqual(w.mag, { ammo: cap - 1, reserve: 0 })
    assert.equal(w.action, '')
    assert.ok(!hull.visible)
  }
})
test('the open side-by-side exposes only the spent shell and the revolver moves a full cylinder of rounds', () => {
  const a = rig('sawedoff')
  const right = a.model.getObjectByName('shell-right')!,
    left = a.model.getObjectByName('shell-left')!
  const home = left.position.z
  a.w.fire()
  a.w.reload()
  a.update(32)
  assert.equal(left.position.z, home)
  assert.ok(right.position.z > home + 1.4)
  a.update(70)
  assert.ok(left.visible && right.visible)
  assert.equal(right.position.z, home)
  const b = rig('revolver')
  const rounds = b.model.getObjectByName('speed-loader')!
  b.w.fire()
  b.w.reload()
  b.update(76)
  assert.ok(
    rounds.parent!.position.x < -3 && rounds.position.z > 3 && rounds.visible,
  )
  b.update(75)
  assert.equal(rounds.position.z, 0)
  assert.ok(Math.abs(rounds.parent!.position.x) < 1e-6)
})

test('a tactical paired reload moves only the magazine which can accept a round', () => {
  const { w, model, update, cues } = rig('dualies')
  const right = model.getObjectByName('lead')!,
    left = model.getObjectByName('twin')!
  const mag = (obj: T.Object3D) => obj.getObjectByName('mag')!
  const home = mag(left).position.clone()
  w.fire()
  update(12)
  w.reload()
  update(57)
  assert.ok(mag(right).position.y < home.y - 15)
  assert.ok(mag(left).visible && mag(left).position.equals(home))
  update(90)
  assert.deepEqual(cues, ['out', 'in'])
  w.mag.ammo = 0
  w.mag.reserve = 1
  cues.length = 0
  w.reload()
  update(57)
  assert.ok(mag(left).position.y < home.y - 15)
  assert.ok(mag(right).visible && mag(right).position.equals(home))
  update(90)
  assert.deepEqual(cues, ['out', 'in', 'bolt'])
  assert.equal(w.mag.ammo, 1)
  assert.equal(right.getObjectByName('bolt')!.position.z, 3)
  assert.equal(left.getObjectByName('bolt')!.position.z, 0)
  assert.ok(w.fire())
  assert.equal(w.lastHand, 'left')
})
