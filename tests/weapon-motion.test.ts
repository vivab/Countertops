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
import { wristMounts } from '../src/wrist'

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
  assert.ok(
    w.equipWeapon(id, WEAPONS.find((g) => g.id === id)?.team === 't' ? 1 : 0),
  )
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

test('USP part and supporting palm move together, sound and HUD change only at contact', () => {
  const { w, model, view, update, cues } = rig('usp')
  const sil = model.getObjectByName('sil')!,
    palm = view.pieces[1].l
  const rest = sil.position.clone(),
    grip = palm.position.clone()
  const contact = () =>
    palm.position
      .clone()
      .sub(sil.position)
      .applyQuaternion(sil.quaternion.clone().invert())
  w.toggleSilencer()
  update(24)
  assert.ok(w.silencer && sil.visible)
  assert.equal(w.fire(), undefined)
  assert.ok(sil.rotation.z > 0 && palm.position.distanceTo(grip) > 18)
  const local = contact()
  update(15)
  assert.ok(!w.silencer && sil.visible)
  assert.ok(sil.position.z < rest.z - 1)
  assert.ok(local.distanceTo(contact()) < 1e-6)
  assert.deepEqual(cues, ['silencer'])
  update(31)
  assert.ok(!sil.visible && !w.silencer && !w.action)
  assert.ok(palm.position.distanceTo(grip) < 1e-6)
  w.toggleSilencer()
  update(30)
  assert.ok(!w.silencer && sil.visible)
  assert.ok(local.distanceTo(contact()) < 1e-6)
  update(44)
  assert.deepEqual(cues, ['silencer', 'silencer'])
  assert.ok(sil.visible && w.silencer)
  assert.ok(sil.position.equals(rest) && palm.position.equals(grip))
  assert.equal(sil.rotation.z, 0)
  assert.equal(w.mag.ammo, 12)
})

test('interruption before and after the silencer hand-off leaves no stray part', () => {
  const { w, view, update, cues } = rig('usp')
  for (const [frames, attached] of [
    [22, true],
    [45, false],
  ] as const) {
    w.toggleSilencer()
    update(frames)
    w.switchTo(0)
    update(31)
    w.toggleSilencer()
    assert.equal(w.action, '')
    w.switchTo(1)
    update(31)
    const sil = view.rig.getObjectByName('usp')!.getObjectByName('sil')!
    assert.equal(w.silencer, attached)
    assert.equal(sil.visible, attached)
    assert.equal(sil.rotation.z, 0)
  }
  assert.deepEqual(cues, ['silencer'])
  w.toggleSilencer()
  w.tick(2, (n) => cues.push(n))
  update(1)
  assert.ok(w.silencer)
  assert.deepEqual(cues, ['silencer', 'silencer'])
})

test('manual lever tracks the support glove through a queued reload and one ejection', () => {
  for (const id of ['awp', 'scout']) {
    const { w, model, view, update, cues } = rig(id)
    const bolt = model.getObjectByName('bolt')!,
      hand = view.pieces[0].l
    const rest = hand.position.clone()
    w.fire()
    update(1)
    w.reload()
    update(12)
    assert.ok(hand.position.distanceTo(rest) > 22)
    const offset = hand.position.z - bolt.position.z
    assert.ok(bolt.rotation.z < -0.46)
    update(7)
    assert.ok(bolt.position.z > 6.8)
    assert.ok(Math.abs(hand.position.z - bolt.position.z - offset) < 1e-6)
    assert.deepEqual(cues, ['cycle'])
    assert.equal(w.progress, 0)
    update(25)
    assert.ok(hand.position.distanceTo(rest) < 1e-5)
    assert.ok(w.progress < 1e-5)
    update(Math.ceil(w.gun.reload / step) + 1)
    assert.deepEqual(cues, ['cycle', 'out', 'in'])
    assert.equal(w.mag.ammo, w.gun.capacity)
    assert.equal(w.action, '')
    assert.ok(hand.position.equals(rest))
  }
})

test('each inspection has a distinct arc and every draw/inspection returns to the idle grip', async () => {
  const { pose } = await import('../src/motion')
  const arcs = new Set<string>()
  for (const g of WEAPONS) {
    if (g.id === 'dualies') continue // two independent wrist pivots tested above
    const w = new Arsenal()
    assert.ok(w.equipWeapon(g.id, g.team === 't' ? 1 : 0))
    w.tick(1, () => {})
    const idle = pose(w)
    for (const action of ['draw', 'inspect']) {
      w.start(action, 1)
      const path = []
      for (let i = 0; i <= 120; i++) {
        w.elapsed = i / 120
        const current = pose(w)
        assert.ok(current.every(Number.isFinite))
        path.push(current)
      }
      assert.deepEqual(path.at(-1), idle, g.id)
      if (action === 'inspect') {
        assert.deepEqual(path[0], idle)
        arcs.add(JSON.stringify([path[76], path[91]]))
      }
    }
  }
  assert.equal(arcs.size, WEAPONS.length - 1)
})

test('pump never stops midway when reload or inspection is tapped during the shot', () => {
  for (const [id, action] of [
    ['nova', 'reload'],
    ['spas', 'inspect'],
  ]) {
    const { w, model, view, update, cues } = rig(id)
    const pump = model.getObjectByName('pump')!
    const hand = view.pieces[0].l
    const start = hand.position.clone()
    w.fire()
    update(5)
    w.start(action, action === 'inspect' ? w.gun.inspect : w.gun.reload)
    update(13)
    assert.equal(w.progress, 0)
    assert.ok(pump.position.z > 5)
    assert.ok(Math.abs(hand.position.z - start.z - pump.position.z) < 1e-6)
    assert.deepEqual(cues, ['cycle'])
    update(15)
    assert.ok(w.progress > 0)
    update(Math.ceil(w.duration / step))
    assert.equal(w.mag.ammo, w.gun.capacity - Number(action === 'inspect'))
    assert.ok(hand.position.equals(start))
    assert.equal(cues.filter((v) => v === 'cycle').length, 1)
  }
})
test('grip magazines and belt box clear the receiver before swinging to the side', () => {
  for (const id of ['mp7', 'mac10', 'm249']) {
    const { w, model, update } = rig(id)
    const mag = model.getObjectByName('mag')!,
      home = mag.position.clone()
    w.fire()
    w.reload()
    update(Math.round((w.duration * 0.32) / step))
    assert.ok(mag.position.y < home.y - 1)
    assert.equal(mag.position.x, home.x)
    update(Math.round((w.duration * 0.14) / step))
    assert.ok(mag.position.x < home.x - 4)
    assert.ok(mag.position.y < home.y - 15)
    update(Math.ceil((w.duration * 0.57) / step))
    assert.ok(home.equals(mag.position) && mag.visible)
    assert.ok(mag.quaternion.angleTo(new T.Quaternion()) < 1e-7)
  }
})

test('belt advances after each shot and shows only available links on a partial refill', () => {
  const { w, model, update } = rig('m249')
  const box = model.getObjectByName('mag')!
  const belt = box.getObjectByName('belt')!
  const count = (n: number) => {
    for (const mesh of belt.children) {
      assert.ok(mesh instanceof T.Mesh)
      const g = mesh.geometry
      assert.equal(g.drawRange.count * 7, g.attributes.position.count * n)
    }
  }
  count(7)
  w.mag.ammo = 2
  w.mag.reserve = 4
  w.fire()
  update(1)
  assert.ok(belt.rotation.y > 0.15)
  count(1)
  update(6)
  assert.equal(belt.rotation.y, 0)
  w.fire()
  update(7)
  count(0)
  w.reload()
  update(Math.round((w.duration * 0.56) / step))
  assert.ok(!box.visible)
  count(4)
  w.switchTo(1)
  update(30)
  w.switchTo(0)
  update(30)
  count(0)
  w.reload()
  update(Math.ceil(w.duration / step))
  count(4)
  assert.deepEqual(w.mag, { ammo: 4, reserve: 0 })
})

test('Desert Eagle fans the lower fingers, keeps the index steady and clears the pose on switching', () => {
  const { w, view, update } = rig('usp')
  const hand = view.pieces[1].r
  const angles = () =>
    ['digit01', 'digit12', 'digit22', 'digit32', 'thumb1'].map((name) =>
      hand.getObjectByName(name)!.quaternion.clone(),
    )
  const compact = angles()
  assert.ok(w.equipWeapon('deagle', 0))
  update(30)
  const ready = angles()
  w.start('inspect', w.gun.inspect)
  update(Math.round((0.45 * w.duration) / step))
  const open = angles()
  assert.ok(open[0].angleTo(ready[0]) < 1e-6)
  for (const i of [1, 2, 3]) assert.ok(open[i].angleTo(ready[i]) > 0.6)
  assert.ok(open[4].angleTo(ready[4]) > 0.1)
  assert.ok(w.equipWeapon('usp', 0))
  update(30)
  angles().forEach((q, i) => assert.ok(q.angleTo(compact[i]) < 1e-6))
})

test('both knife inspections keep the wrists aligned and the fingertip on the flat', () => {
  for (const id of ['knife-ct', 'knife-t']) {
    const { w, view, update, cues } = rig(id)
    const { l, r } = view.pieces[2]
    const tip = l.getObjectByName('digit03')!
    const hands = [l, r].map((h) => h.getObjectByName('handBasis')!)
    const handToArm = (i: number) => {
      // The left palm is mirrored. Read rotation independently of its scale.
      const palm = hands[i]
      return palm
        .parent!.quaternion.clone()
        .multiply(palm.quaternion)
        .invert()
        .multiply(view.arms[i].quaternion)
    }
    const cuff = hands.map((_, i) => handToArm(i))
    const previous = view.rig.quaternion.clone()
    const trace: number[] = []
    w.start('inspect', w.gun.inspect)
    for (let frame = 0; frame < 180 && w.action; frame++) {
      update(1)
      view.rig.updateMatrixWorld(true)
      assert.ok(previous.angleTo(view.rig.quaternion) < 0.1, id + ' jump')
      previous.copy(view.rig.quaternion)
      for (const [i, hand] of hands.entries()) {
        const pose = handToArm(i)
        assert.ok(pose.angleTo(cuff[i]) < 1e-6, id + ' wrist twist')
        const armAxis = new T.Vector3(0, 1, 0).applyQuaternion(pose)
        assert.ok(armAxis.z > Math.cos(Math.PI / 6), id + ' bent wrist')
        const anchor = hand.getWorldPosition(new T.Vector3())
        const sleeve = view.arms[i].getWorldPosition(new T.Vector3())
        assert.ok(anchor.distanceTo(sleeve) < 1e-6, id + ' separated cuff')
      }
      if (w.progress > 0.49 && w.progress < 0.66) {
        const p = view.rig.worldToLocal(tip.getWorldPosition(new T.Vector3()))
        assert.ok(p.x > 0.8 && p.x < 1.2 && Math.abs(p.y) < 0.1, id)
        trace.push(p.z)
      }
    }
    assert.equal(w.action, '')
    assert.ok(trace.length >= 24 && trace.at(-1)! - trace[0] > 5)
    assert.deepEqual(cues, ['cloth', 'brush', 'cloth'])
  }
})

test('interrupting the knife inspection starts a strike immediately and cancels future cues', () => {
  const { w, view, update, cues } = rig('knife-ct')
  w.start('inspect', w.gun.inspect)
  update(48)
  const before = view.rig.quaternion.clone()
  assert.ok(w.fire())
  update(1)
  assert.equal(w.action, 'slash')
  assert.ok(view.rig.quaternion.angleTo(before) < 0.1)
  update(180)
  assert.equal(w.action, '')
  assert.deepEqual(cues, ['cloth'])
})

test('all equipped hands stay seated and within the bend cone throughout the animation', () => {
  const view = new View(make)
  const w = new Arsenal()
  const p = { ground: true, land: 0, speed: 0, duck: 0, phase: 0, vy: 0 }
  let frame = 0,
    team: 0 | 1 = 0
  function advance(frames: number) {
    for (let i = 0; i < frames; i++) {
      w.tick(step, () => {})
      p.phase += p.speed * step * 2.45
      view.update(w, p as Player, ++frame * step, team)
      const id = w.gun.id
      const slot = w.slot
      const part = view.pieces[slot]
      const twin = id === 'dualies'
      const stock = view.rig.getObjectByName('stockHand')!
      const hands = [
        twin
          ? view.rig.children.find((o) => o.visible && o.scale.x < 0)!
          : part.l,
        stock.visible ? stock : part.r,
      ]
      hands.forEach((h, j) => {
        const arm = view.arms[j]
        const context = [id, w.action, i, j].join(' ')
        assert.ok(
          h.visible && Number.isFinite(view.rig.position.length()),
          context,
        )
        const end = arm.localToWorld(new T.Vector3(0, 33, 0))
        const inFrame =
          end.z < -0.01 &&
          Math.abs(end.x) < -1.17 * end.z &&
          Math.abs(end.y) < -0.543 * end.z
        assert.ok(!inFrame, context + ' exposed sleeve end')
        const palm =
          slot === 2 || (!j && !slot)
            ? h.getObjectByName('handBasis')
            : undefined
        const mount = palm
          ? wristMounts.cradle
          : !j && !twin
            ? wristMounts.brace
            : h === stock
              ? wristMounts.stock
              : wristMounts.pistol
        const center = (
          palm ? palm.position.clone() : new T.Vector3(...mount.origin)
        )
          .multiply(h.scale)
          .applyQuaternion(h.quaternion)
          .add(h.position)
        assert.ok(arm.position.distanceTo(center) < 0.001, context + ' cuff')
        const axis = new T.Vector3(...mount.towardElbow)
        if (h.scale.x < 0) axis.x *= -1
        if (palm) axis.applyQuaternion(palm.quaternion)
        const bend = axis
          .applyQuaternion(h.quaternion)
          .angleTo(new T.Vector3(0, 1, 0).applyQuaternion(arm.quaternion))
        assert.ok(bend <= (28.01 * Math.PI) / 180, context + ' bend ' + bend)
      })
    }
  }
  for (const g of WEAPONS) {
    team = g.team === 't' ? 1 : 0
    assert.ok(w.equipWeapon(g.id, team))
    advance(45)
    p.speed = g.speed
    advance(25)
    p.ground = false
    p.vy = 4
    advance(12)
    p.vy = -4
    advance(12)
    p.ground = true
    p.vy = 0
    p.speed = 0
    p.land = 0.06
    p.duck = 1
    advance(14)
    p.land = p.duck = 0
    w.start('inspect', g.inspect)
    advance(Math.ceil(g.inspect / step) + 5)
    assert.ok(w.fire(false), g.id)
    advance(80)
    if (g.slot !== 2) {
      w.mag.ammo = 0
      w.reload()
      assert.equal(w.action, 'reload', g.id)
      advance(Math.ceil(g.reload / step) + 5)
    }
  }
})

test('switches lower the complete prior pose before showing the new grip', () => {
  const { w, view, update } = rig('ak47')
  for (const slot of [1, 2, 0]) {
    const old = view.pieces[w.slot]
    w.start('inspect', w.gun.inspect)
    update(36)
    const start = view.rig.position.y
    const hold = old.r.position.clone()
    view.lowerWeapon()
    w.switchTo(slot)
    update(3)
    assert.ok(old.r.visible && old.r.position.equals(hold))
    assert.ok(view.rig.position.y < start - 0.06)
    update(3)
    assert.ok(view.pieces[slot].r.visible)
    assert.ok(view.rig.position.y < -0.4)
    update(24)
    assert.ok(view.rig.position.y > -0.2)
    assert.equal(w.action, '')
  }
})

test('each utility has a bounded lift and returns to the equipped model', () => {
  const { view, w, update } = rig('m4')
  for (const id of [
    'flash',
    'fake-flash',
    'he',
    'smoke',
    'molotov',
    'incendiary',
  ] as const) {
    const ammo = w.mag.ammo
    view.showUtility(id)
    update(1)
    const start = view.rig.position.y
    update(18)
    assert.ok(view.rig.position.y > start + 0.15)
    assert.ok(view.pieces[1].r.visible)
    for (const arm of view.arms)
      assert.ok(Number.isFinite(arm.quaternion.length()))
    view.showUtility(null)
    update(1)
    update(18)
    assert.ok(view.pieces[0].r.visible)
    assert.equal(w.mag.ammo, ammo)
  }
})
