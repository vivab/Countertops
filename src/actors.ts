import { grips } from './grips'
import type { WeaponDef } from './weapon-catalog'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Kit } from './models'
import { clamp } from './simulation'
import {
  NpcLocomotion,
  type FootClear,
  type FootFloor,
  type NpcPose,
} from './npc-locomotion'
type Part = {
  node: T.Object3D
  collider: R.Collider
  rest: T.Vector3
  offset: number
  zone: string
  body?: R.RigidBody
}
// Keep the physical skeleton articulated without unlimited spherical folding.
function jointFor(
  world: R.World,
  parent: Part,
  child: Part,
  anchor: T.Vector3,
) {
  const a = parent.body!,
    b = child.body!
  const qa = new T.Quaternion().copy(a.rotation())
  const qb = new T.Quaternion().copy(b.rotation())
  const localA = anchor
    .clone()
    .sub(a.translation())
    .applyQuaternion(qa.clone().invert())
  const localB = anchor
    .clone()
    .sub(b.translation())
    .applyQuaternion(qb.clone().invert())
  const name = child.node.name
  if (name === 'spine' || name === 'head' || name.endsWith('Thigh')) {
    // Preserve the animated yaw and roll when constructing the hinge.
    const relative = new T.Euler().setFromQuaternion(
      qa.clone().invert().multiply(qb),
      'XYZ',
    )
    const frame2 = new T.Quaternion()
      .setFromEuler(new T.Euler(0, relative.y, relative.z))
      .invert()
    const axis1 = new V(1, 0, 0)
    const axis2 = axis1.clone().applyQuaternion(frame2)
    const joint = world.createImpulseJoint(
      R.JointData.revoluteWithAxes(localA, localB, axis1, axis2),
      a,
      b,
      true,
    ) as R.RevoluteImpulseJoint
    joint.setLocalFrame1(localA, new T.Quaternion())
    joint.setLocalFrame2(localB, frame2)
    const isThigh = name.endsWith('Thigh')
    joint.setLimits(isThigh ? -1.05 : -0.48, isThigh ? 0.72 : 0.55)
    joint.configureMotorModel(R.MotorModel.AccelerationBased)
    joint.configureMotorPosition(
      isThigh ? -0.14 : 0.02,
      isThigh ? 14 : 25,
      isThigh ? 5 : 6,
    )
    joint.setContactsEnabled(false)
    return
  }
  if (name.endsWith('Shin') || name.endsWith('Fore') || name.endsWith('Arm')) {
    // Preserve the animated arm's rotation plane.
    const relative = qa.clone().invert().multiply(qb)
    if (relative.w < 0)
      relative.set(-relative.x, -relative.y, -relative.z, -relative.w)
    const axis = name.endsWith('Shin')
      ? new V(1, 0, 0)
      : new V(relative.x, relative.y, relative.z)
    if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0)
    axis.normalize()
    const joint = world.createImpulseJoint(
      R.JointData.revolute(localA, localB, axis),
      a,
      b,
      true,
    ) as R.RevoluteImpulseJoint
    const shin = name.endsWith('Shin'),
      arm = name.endsWith('Arm')
    joint.setLimits(
      shin ? -0.07 : arm ? -0.22 : -0.04,
      shin ? 1.65 : arm ? 1.95 : 2.15,
    )
    joint.configureMotorModel(R.MotorModel.AccelerationBased)
    joint.configureMotorPosition(
      shin ? 0.25 : arm ? 0.32 : 0.68,
      shin ? 12 : arm ? 5 : 7,
      4,
    )
    joint.setContactsEnabled(false)
    return
  }
  world.createImpulseJoint(R.JointData.spherical(localA, localB), a, b, true)
}
// Integrate a smooth pause so patrol position and speed stay continuous.
const ease = (u: number) => {
  const x = clamp(u)
  return x * x * (3 - 2 * x)
}
const easeIntegral = (u: number) => u * u * u * (1 - 0.5 * u)
const jumpPeriod = 6
const pauseStart = 2.08
const pauseRamp = 0.3
const pauseHold = 1.36
const launch = 2.58
const flight = 0.8
const touchDown = launch + flight
const pauseEnd = pauseStart + pauseRamp * 2 + pauseHold
function patrolTime(time: number) {
  const n = Math.floor(time / jumpPeriod)
  const t = time - n * jumpPeriod - pauseStart
  const stop =
    t <= 0
      ? 0
      : t < pauseRamp
        ? pauseRamp * easeIntegral(t / pauseRamp)
        : t < pauseRamp + pauseHold
          ? t - pauseRamp / 2
          : t < pauseRamp * 2 + pauseHold
            ? pauseRamp / 2 +
              pauseHold +
              pauseRamp *
                ((t - pauseRamp - pauseHold) / pauseRamp -
                  easeIntegral((t - pauseRamp - pauseHold) / pauseRamp))
            : pauseRamp + pauseHold
  return time - n * (pauseRamp + pauseHold) - stop
}
export class Actor {
  details: T.Mesh[] = []
  model: T.Object3D
  private nodeCache = new Map<string, T.Object3D>()
  bodyCollider?: R.Collider
  private droppedHands: {
    hand: T.Object3D
    fore: Part
    offset: T.Vector3
    rotation: T.Quaternion
    homePosition: T.Vector3
    homeRotation: T.Quaternion
    homeScale: T.Vector3
  }[] = []
  parts: Part[] = []
  hp = 100
  hurt = 0
  weapon: number
  private magazineHome = -1
  private slideHome = 0
  private reloadBlend = 0
  private aimPitch = 0
  private flash?: T.Mesh
  private static flashGeo = new T.OctahedronGeometry(1, 0)
  private static flashLight = new T.MeshBasicMaterial({
    color: 0xffdd98,
    toneMapped: false,
  })
  hands: T.Object3D[] = []
  gun: T.Object3D
  private motionTime?: number
  private motionBlend = 0
  private jumpCycle = -1
  private readonly groundMotion = new NpcLocomotion()
  private aimBlend = 0
  private strideSwing = 0
  private strideLean = 0
  private torsoTwist = 0
  private sensorPosition = new V()
  private sensorOffset = new V()
  private sensorScale = new V()
  private sensorRotation = new T.Quaternion()
  private fallSequence = 0
  constructor(
    private make: Kit,
    scene: T.Scene,
    public world: R.World,
    private ct: boolean,
    public x: number,
    public z: number,
    public local = false,
  ) {
    this.model = make(ct ? 'ct' : 't')
    this.model.scale.setScalar(0.01)
    this.model.position.set(x, 0, z)
    scene.add(this.model)
    this.gun = make(ct ? 'gun1' : 'gun0')
    this.node('spine').add(this.gun)
    this.weapon = ct ? 1 : 0
    this.magazineHome = ct ? -2 : -1
    if (!local) {
      this.hands = ['right', 'left'].map((side) =>
        make('grip' + side + this.weapon),
      )
      this.gun.add(...this.hands)
    }
    this.model.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = !local
        o.geometry.computeBoundingSphere()
        if (
          !this.gun.getObjectById(o.id) &&
          o.geometry.boundingSphere.radius < 4 &&
          !this.node('head').getObjectById(o.id)
        )
          this.details.push(o)
      }
    })
    if (local) {
      this.node('spine').visible = false
      return
    }
    const part = (
      name: string,
      zone: string,
      off: number,
      r: number,
      h: number,
    ) => {
      const collider = world.createCollider(
        R.ColliderDesc.capsule(h, r).setSensor(true),
      )
      this.parts.push({
        node: this.node(name),
        rest: this.node(name).position.clone(),
        offset: off,
        zone,
        collider,
      })
    }
    part('hips', 'Корпус', 0, 0.155, 0.02)
    part('spine', 'Корпус', 0.257, 0.187, 0.09)
    part('head', 'Голова', 0.153, 0.108, 0.042)
    for (const s of ['L', 'R']) {
      part(s + 'Thigh', 'Нога', -0.21, 0.086, 0.14)
      part(s + 'Shin', 'Нога', -0.218, 0.07, 0.155)
      part(s + 'Arm', 'Рука', -0.15, 0.077, 0.09)
      part(s + 'Fore', 'Рука', -0.15, 0.063, 0.12)
    }
    this.pose(0)
  }
  node(name: string) {
    let n = this.nodeCache.get(name)
    if (!n) {
      n = this.model.getObjectByName(name)!
      if (n) this.nodeCache.set(name, n)
    }
    return n!
  }
  equipBot(gun: WeaponDef) {
    if (this.local || this.hp <= 0) return
    this.reloadBlend = 0
    this.aimPitch = 0
    const name = 'npc_' + gun.id
    if (this.gun.name === name) return
    const replacement = this.make(name)
    this.gun.removeFromParent()
    this.gun = replacement
    this.weapon = gun.slot
    this.hands = ['right', 'left'].map((side) =>
      this.make('grip' + side + this.weapon),
    )
    this.gun.add(...this.hands)
    this.gun.traverse((o) => {
      if (o instanceof T.Mesh) o.castShadow = true
    })
    this.magazineHome = this.gun.getObjectByName('mag')!.position.y
    this.slideHome = this.gun.getObjectByName('bolt')!.position.z
    this.flash = new T.Mesh(Actor.flashGeo, Actor.flashLight)
    this.flash.position.fromArray(this.gun.userData.muzzle)
    this.flash.position.z -= 2
    this.flash.scale.set(1.6, 1.6, 4)
    this.flash.visible = false
    this.gun.add(this.flash)
    this.node('spine').add(this.gun)
    this.pose(0)
  }
  aimAt(dt: number, pitch: number, reloadProgress: number) {
    this.aimPitch +=
      (clamp(pitch, -0.52, 0.52) - this.aimPitch) * (1 - Math.exp(-dt * 12))
    this.reloadBlend = Math.sin(Math.PI * reloadProgress) ** 2
  }
  enableBodyCollision() {
    if (this.local || this.bodyCollider) return
    this.bodyCollider = this.world.createCollider(
      R.ColliderDesc.capsule(0.58, 0.31).setCollisionGroups(0x00080001),
    )
    this.syncBodyCollision(0)
  }
  private syncBodyCollision(duck: number) {
    const c = this.bodyCollider
    if (!c) return
    if (!c.isEnabled()) c.setEnabled(true)
    const h = 0.58 - 0.14 * clamp(duck)
    if (Math.abs(c.halfHeight() - h) > 0.001) c.setHalfHeight(h)
    const p = this.model.position
    c.setTranslation({ x: p.x, y: p.y + h + 0.31, z: p.z })
  }
  dispose() {
    if (this.bodyCollider) {
      this.world.removeCollider(this.bodyCollider, true)
      this.bodyCollider = undefined
    }
    for (const p of this.parts) {
      if (p.body) this.world.removeRigidBody(p.body)
      this.world.removeCollider(p.collider, true)
    }
    this.parts.length = 0
    this.model.removeFromParent()
    this.nodeCache.clear()
  }
  animate(time: number, moving: boolean, eye: T.Vector3, low: boolean) {
    if (this.hp <= 0) {
      this.follow()
      return
    }
    const cycle = Math.floor(time / jumpPeriod)
    const t = time - cycle * jumpPeriod
    const previousMotionTime = this.motionTime
    const dt =
      this.motionTime === undefined ? 0 : clamp(time - this.motionTime, 0, 0.1)
    if (this.motionTime === undefined) this.motionBlend = moving ? 1 : 0
    this.motionTime = time
    const trigger = cycle * jumpPeriod + pauseStart
    if (
      moving &&
      previousMotionTime !== undefined &&
      previousMotionTime < trigger &&
      time >= trigger &&
      time - trigger <= 0.05
    )
      this.jumpCycle = cycle
    const jumping = this.jumpCycle === cycle && t < pauseEnd
    const go = moving || jumping
    this.motionBlend +=
      ((go ? 1 : 0) - this.motionBlend) * (1 - Math.exp(-dt * 4))
    const walk = this.motionBlend * (this.x < 0 ? 0.58 : 1)
    const pace = patrolTime(time)
    const phase = pace * (this.x < 0 ? 1.8 : 2.55)
    const pause =
      ease((t - pauseStart) / pauseRamp) *
      (1 - ease((t - pauseStart - pauseRamp - pauseHold) / pauseRamp))
    const u = clamp((t - launch) / flight)
    const airborne = jumping && t >= launch && t < touchDown
    const height = airborne ? 0.7848 * 4 * u * (1 - u) : 0
    const air = airborne ? Math.sin(Math.PI * u) ** 2 : 0
    const prep = jumping
      ? ease((t - 2.18) / 0.25) * (1 - ease((t - 2.43) / 0.15))
      : 0
    const land = jumping
      ? ease((t - touchDown) / 0.1) * (1 - ease((t - touchDown - 0.1) / 0.27))
      : 0
    const baseDuck =
      this.x > 0 ? 0.85 * ease(Math.max(0, Math.sin(time * 0.66 - 1))) : 0
    const duck = clamp(
      baseDuck * (1 - (jumping ? pause : 0)) + prep * 0.73 + land * 0.92,
    )
    this.model.position.set(
      this.x + walk * 1.35 * Math.sin(phase),
      height,
      this.z,
    )
    this.model.rotation.y = walk * Math.cos(phase) * 1.25
    const detail =
      this.model.position.distanceToSquared(eye) < (low ? 100 : 320)
    for (const mesh of this.details) mesh.visible = detail
    this.pose(
      time,
      walk * Math.abs(Math.cos(phase)) * (1 - pause),
      pace * (this.x < 0 ? 0.58 : 1) * 10,
      duck,
      air,
    )
  }
  // Solve the triangle shoulder/elbow/wrist in spine-local centimetres.
  // A projected pole vector keeps each elbow below and outside the chest.
  reach(side: number, hand: T.Object3D, wrist: number[]) {
    const prefix = side < 0 ? 'L' : 'R'
    const upper = this.node(prefix + 'Arm'),
      lower = this.node(prefix + 'Fore')
    const target = new V()
      .fromArray(wrist)
      .multiply(hand.scale)
      .applyQuaternion(hand.quaternion)
      .add(hand.position)
      .applyQuaternion(this.gun.quaternion)
      .add(this.gun.position)
    const dir = target.clone().sub(upper.position)
    const distance = Math.max(0.001, dir.length())
    dir.divideScalar(distance)
    const pole = new V(side * 0.48, -1, -0.28)
    pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const l1 = 31,
      l2 = Math.max(26, distance - l1 + 0.2)
    const axial = clamp(
      (l1 * l1 + distance * distance - l2 * l2) / (2 * distance),
      -l1,
      l1,
    )
    const elbow = pole
      .multiplyScalar(Math.sqrt(l1 * l1 - axial * axial))
      .addScaledVector(dir, axial)
    const down = new V(0, -1, 0)
    upper.quaternion.setFromUnitVectors(down, elbow.clone().normalize())
    lower.quaternion
      .setFromUnitVectors(
        down,
        target.sub(upper.position).sub(elbow).normalize(),
      )
      .premultiply(upper.quaternion.clone().invert())
    lower.scale.y = l2 / 26
  }
  // Ground-contact two-link leg IK in centimetres, preserving model lengths.
  legPose(walk: number, phase: number, duck: number, air: number) {
    const hips = this.node('hips')
    const stride = walk * (1 - 0.45 * duck) * (1 - 0.75 * air)
    hips.position.z = -13 * duck
    const targets = ['L', 'R'].map((s, i) => {
      const side = i * 2 - 1
      const p = phase + i * Math.PI
      const roll = side * (0.06 + 0.055 * duck + 0.03 * air)
      const y =
        10 +
        7.5 * stride * Math.max(0, Math.sin(p)) ** 1.5 +
        air * (i === 0 ? 15 : 10)
      const z =
        19 * stride * Math.cos(p) + side * 2 * duck + air * (i === 0 ? 13 : -5)
      return { s, side, roll, y, z }
    })
    let lower = 0,
      upper = Infinity
    for (const t of targets) {
      const dz = t.z - hips.position.z
      lower = Math.max(
        lower,
        t.y + Math.sqrt(Math.max(0, 58 ** 2 - dz ** 2)) * Math.cos(t.roll),
      )
      upper = Math.min(
        upper,
        t.y + Math.sqrt(Math.max(0, 81.7 ** 2 - dz ** 2)) * Math.cos(t.roll),
      )
    }
    hips.position.y = clamp(
      91.4 -
        28 * duck -
        2 * stride -
        4 * air +
        1.1 * stride * Math.sin(phase * 2) ** 2,
      lower,
      upper,
    )
    const l1 = 43,
      l2 = 39
    for (const t of targets) {
      const dy = (t.y - hips.position.y) / Math.cos(t.roll)
      const dz = t.z - hips.position.z
      const dist = Math.hypot(dy, dz)
      const knee = Math.acos(
        clamp((dist * dist - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1),
      )
      const pitch =
        Math.atan2(-dz, -dy) -
        Math.atan2(l2 * Math.sin(knee), l1 + l2 * Math.cos(knee))
      const thigh = this.node(t.s + 'Thigh'),
        shin = this.node(t.s + 'Shin'),
        boot = this.node(t.s + 'Boot')
      thigh.rotation.set(pitch, 0, t.roll, 'ZXY')
      shin.rotation.set(knee, 0, 0)
      const inverse = thigh.quaternion
        .clone()
        .multiply(shin.quaternion)
        .invert()
      boot.rotation.set(0, t.side * 0.19, 0)
      boot.quaternion.premultiply(inverse)
    }
  }
  // The actual moving avatar root determines the contact trajectory, so
  // navigation slowdown, turns and stair elevations are reflected in its pose.
  // Local first-person legs and the airborne sandbox demo retain their own IK.
  resetLocomotion(side: 0 | 1 = 0) {
    this.groundMotion.reset(side)
    this.aimBlend = 0
    this.strideSwing = this.strideLean = this.torsoTwist = 0
  }
  locomote(
    time: number,
    dt: number,
    duck: number,
    aiming: boolean,
    recoil: number,
    floor: FootFloor,
    clear?: FootClear,
  ) {
    if (this.hp <= 0) {
      this.follow()
      return
    }
    const frame = this.groundMotion.sample(
      this.model.position,
      this.model.rotation.y,
      duck,
      dt,
      floor,
      clear,
    )
    this.aimBlend +=
      ((aiming ? 1 : 0) - this.aimBlend) * (1 - Math.exp(-dt * 9))
    // Body mass follows foot contacts with smoothly damped follow-through.
    // Avoid snapping the torso to its stationary pose when the last step lands.
    const blend = 1 - Math.exp(-dt * 11)
    this.torsoTwist +=
      (frame.turning * (0.18 - 0.1 * this.aimBlend) - this.torsoTwist) * blend
    this.strideSwing +=
      (frame.speed * Math.sin(frame.phase) - this.strideSwing) * blend
    this.strideLean +=
      (-0.043 * frame.lateral - 0.026 * frame.turning - this.strideLean) * blend
    this.pose(
      time,
      frame.speed,
      frame.phase,
      duck,
      0,
      frame,
      this.aimBlend,
      recoil,
    )
    return frame
  }
  private plantedLegPose(frame: NpcPose) {
    const hips = this.node('hips')
    hips.position.set(frame.hipX, frame.hipY, frame.hipZ)
    const root = this.model.position,
      yaw = this.model.rotation.y
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    for (const [i, prefix] of ['L', 'R'].entries()) {
      const thigh = this.node(prefix + 'Thigh'),
        shin = this.node(prefix + 'Shin'),
        boot = this.node(prefix + 'Boot')
      const foot = frame.feet[i]
      const dx = foot.x - root.x,
        dz = foot.z - root.z
      const x = (dx * c - dz * s) * 100 - hips.position.x - thigh.position.x
      const y = (foot.y - root.y) * 100 - hips.position.y
      const z = (dx * s + dz * c) * 100 - hips.position.z
      // World-locked ankle target becomes a local two-link triangle. Roll
      // handles diagonal steps; both original rigid limb lengths stay fixed.
      const roll = Math.atan2(x, Math.max(1e-3, -y))
      const dy = -Math.hypot(x, y)
      const l1 = 43,
        l2 = 39,
        d = Math.hypot(dy, z)
      const knee = Math.acos(
        clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1),
      )
      const pitch =
        Math.atan2(-z, -dy) -
        Math.atan2(l2 * Math.sin(knee), l1 + l2 * Math.cos(knee))
      thigh.rotation.set(pitch, 0, roll, 'ZXY')
      shin.rotation.set(knee, 0, 0)
      const inverse = thigh.quaternion
        .clone()
        .multiply(shin.quaternion)
        .invert()
      // Airborne ankle rolls gently after toe-off, then straightens for the
      // next contact. A planted foot stays level; its IK is unchanged.
      const swing = frame.phase % Math.PI
      const toe = foot.planted
        ? 0
        : (0.13 + frame.speed * 0.42) * Math.sin(swing) * Math.cos(swing)
      boot.rotation.set(toe, foot.yaw - yaw, 0)
      boot.quaternion.premultiply(inverse)
    }
  }
  pose(
    time: number,
    walk = 0,
    phase = 0,
    duck = 0,
    air = 0,
    contacts?: NpcPose,
    aim = 0,
    recoil = 0,
  ) {
    if (this.hp <= 0) {
      this.follow()
      return
    }
    const idle = Math.sin(time * 2.6)
    const head = this.node('head'),
      torso = this.node('spine')
    if (this.local)
      this.node('hips').position.y =
        92 - duck * 48 + walk * Math.abs(Math.sin(phase)) * 2
    else if (contacts) this.plantedLegPose(contacts)
    else this.legPose(walk, phase, duck, air)
    torso.rotation.set(
      0.08 +
        0.27 * duck +
        idle * 0.018 -
        this.hurt * 0.3 +
        (this.local ? 0 : air * 0.12 + duck * 0.18) +
        (contacts ? walk * 0.095 * (1 - aim * 0.6) : 0),
      contacts
        ? 0.055 + this.torsoTwist + this.strideSwing * 0.1 * (1 - aim * 0.65)
        : 0.14,
      0.013 * idle + (contacts ? this.strideLean : 0),
    )
    head.rotation.set(
      -torso.rotation.x + 0.045,
      -0.07 -
        (contacts ? this.strideSwing * 0.035 - this.torsoTwist * 0.38 : 0),
      -torso.rotation.z * 0.72,
    )
    head.position.x = -0.6
    const pistol = this.weapon === 1
    const cycle = (time + (pistol ? 4 : 0)) % 10
    const reload = contacts
      ? this.reloadBlend
      : cycle >= 6 && cycle <= 8
        ? Math.sin(((cycle - 6) * Math.PI) / 2) ** 2
        : 0
    const shot = contacts
      ? clamp(recoil)
      : cycle < 0.5
        ? Math.exp(-(cycle % (pistol ? 0.25 : 0.1)) * 25)
        : 0
    const transition = clamp(reload * 2.35)
    const pull = clamp((reload - 0.49) * 2)
    const base = grips[this.weapon]
    this.gun.position.set(
      pistol ? -2 : -8,
      (pistol ? 41 : 39) -
        reload * 8 +
        shot * 1.6 +
        idle * 0.4 -
        (contacts ? (1 - aim) * 4 : 0),
      (pistol ? 49 : 37) -
        shot * 2 -
        reload * (pistol ? 12 : 3) -
        (contacts ? (1 - aim) * 3 : 0),
    )
    const magazine = this.gun.getObjectByName('mag')!
    const topFeed = this.gun.name === 'npc_p90'
    magazine.position.y = this.magazineHome + pull * (topFeed ? 12 : -13)
    this.gun.getObjectByName('bolt')!.position.z = this.slideHome + shot * 2.8
    if (this.flash) this.flash.visible = !!contacts && shot > 0.51
    this.gun.rotation.set(
      (contacts
        ? torso.rotation.x + aim * this.aimPitch
        : pistol
          ? 0.12
          : 0.17) +
        shot * 0.12 +
        reload * (pistol ? 0.19 : -0.21) +
        duck * 0.19 +
        (contacts ? (1 - aim) * 0.15 + walk * 0.018 * Math.cos(phase) : 0),
      Math.PI -
        (contacts ? torso.rotation.y : pistol ? 0.025 : -0.115) +
        reload * 0.21,
      -0.05 - reload * 0.43,
      'YXZ',
    )
    if (!this.local) {
      const [right, left] = this.hands
      const contact = this.gun.userData
      right.position.fromArray(contact.primary ?? base.right)
      left.position.fromArray(contact.support ?? base.left)
      if (!pistol) left.position.z = Math.max(-24, left.position.z)
      const magOffset = contact.magContact
        ? new V().fromArray(contact.magContact)
        : pistol
          ? new V(0, -4, 1)
          : new V(0, -8, -1)
      left.position.lerp(magazine.position.clone().add(magOffset), transition)
      left.position.x -= Math.sin(transition * Math.PI) * 8
      left.rotation.y = pistol ? 0 : -transition * 1.35
      this.reach(-1, right, base.trigger)
      this.reach(1, left, base.support)
    }
    if (this.local)
      for (const [i, s] of ['L', 'R'].entries()) {
        const side = i * 2 - 1,
          sw = Math.cos(phase) * walk * side
        this.node(s + 'Thigh').rotation.set(
          -0.58 * sw - 0.84 * duck - air * (0.61 + side * 0.28),
          0,
          0.085 * side,
        )
        this.node(s + 'Shin').rotation.x =
          Math.max(0, sw) * 0.71 + duck * 1.74 + 0.61 * air
        this.node(s + 'Boot').rotation.x = -0.9 * duck
        this.node(s + 'Boot').rotation.y = side * 0.19
      }
    if (this.local) return
    this.syncBodyCollision(duck)
    this.model.updateMatrixWorld(true)
    for (const { node, offset, collider } of this.parts) {
      // World matrices were just updated. Avoid two ancestor traversals and
      // three temporary objects for every sensor on every simulation step.
      node.matrixWorld.decompose(
        this.sensorPosition,
        this.sensorRotation,
        this.sensorScale,
      )
      this.sensorOffset.set(0, offset, 0).applyQuaternion(this.sensorRotation)
      collider.setTranslation(this.sensorPosition.add(this.sensorOffset))
      collider.setRotation(this.sensorRotation)
    }
  }
  damage(part: Part, amount: number, dir: T.Vector3) {
    if (this.hp <= 0 || this.local) return
    this.hp -= Math.round(
      amount * (part.zone === 'Голова' ? 4 : part.zone === 'Корпус' ? 1 : 0.72),
    )
    this.hurt = 1
    if (this.hp > 0) return
    this.bodyCollider?.setEnabled(false)
    this.gun.visible = false
    const sway = Math.sin(
      ++this.fallSequence * 2.4 +
        this.model.position.x * 1.1 +
        this.model.position.z * 0.47,
    )
    const impact = dir.clone().normalize()
    // Distribute momentum over the torso instead of whipping a light
    // extremity. Keep joint limits and ground contacts active on every fall.
    for (const p of this.parts) {
      const c = p.collider
      c.setEnabled(false)
      const b = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setRotation(c.rotation())
          .setTranslation(...new V().copy(c.translation()).toArray())
          .setAngularDamping(2.4)
          .setLinearDamping(0.35)
          .setAdditionalSolverIterations(p.node.name === 'hips' ? 3 : 0),
      )
      this.world.createCollider(
        R.ColliderDesc.capsule(
          p.node.name === 'head'
            ? this.ct
              ? 0.04
              : 0.06
            : p.node.name === 'spine'
              ? 0.06
              : c.halfHeight(),
          p.node.name === 'head'
            ? this.ct
              ? 0.157
              : 0.13
            : p.node.name === 'spine'
              ? 0.22
              : c.radius(),
        )
          .setMass(
            p.node.name === 'hips'
              ? 12
              : p.node.name === 'spine'
                ? 17
                : p.node.name === 'head'
                  ? 4.5
                  : p.node.name.endsWith('Thigh')
                    ? 7
                    : p.node.name.endsWith('Shin')
                      ? 4
                      : p.node.name.endsWith('Arm')
                        ? 2.5
                        : 1.5,
          )
          .setFriction(0.78)
          .setRestitution(0.01)
          .setCollisionGroups(0x00020001),
        b,
      )
      p.body = b
      if (p.node.name.endsWith('Shin')) {
        // Boots stay attached to the shin during ragdoll. Fit their visible
        // toe/sole extent rather than allowing it to sink through the floor.
        const boot = this.node(p.node.name.replace('Shin', 'Boot'))
        const inv = new T.Quaternion().copy(b.rotation()).invert()
        const offset = boot
          .localToWorld(new V(0, -2.0, 5))
          .sub(b.translation())
          .applyQuaternion(inv)
        const rot = inv
          .clone()
          .multiply(boot.getWorldQuaternion(new T.Quaternion()))
          .multiply(
            new T.Quaternion().setFromAxisAngle(new V(1, 0, 0), Math.PI / 2),
          )
        this.world.createCollider(
          R.ColliderDesc.capsule(0.066, 0.078)
            .setTranslation(...offset.toArray())
            .setRotation(rot)
            .setMass(0)
            .setFriction(0.78)
            .setRestitution(0.01)
            .setCollisionGroups(0x00020001),
          b,
        )
      }
      const parent = this.parts.find((a) => a.node === p.node.parent)
      if (parent?.body)
        jointFor(this.world, parent, p, p.node.getWorldPosition(new V()))
      if (part === p) b.applyImpulse(impact.clone().multiplyScalar(6), true)
      if (p.node.name === 'spine' || p.node.name === 'hips') {
        const spine = p.node.name === 'spine'
        const impulse = impact.clone().multiplyScalar(spine ? 11 : 6)
        impulse.x += sway * (spine ? 5 : -2)
        impulse.z += (spine ? -3 : 1) * Math.cos(this.model.rotation.y)
        b.applyImpulse(impulse, true)
      }
    }
    // Gloves are normally attached to the held model. Preserve them on the
    // fallen character when that model becomes hidden.
    this.model.updateMatrixWorld(true)
    this.droppedHands = this.hands.map((hand, i) => {
      const fore = this.parts.find(
        (p) => p.node.name === (i === 0 ? 'LFore' : 'RFore'),
      )!
      const body = fore.body!
      const inv = new T.Quaternion().copy(body.rotation()).invert()
      const offset = hand
        .getWorldPosition(new V())
        .sub(body.translation())
        .applyQuaternion(inv)
      const rotation = inv
        .clone()
        .multiply(hand.getWorldQuaternion(new T.Quaternion()))
      const homePosition = hand.position.clone(),
        homeRotation = hand.quaternion.clone(),
        homeScale = hand.scale.clone()
      this.model.attach(hand)
      return {
        hand,
        fore,
        offset,
        rotation,
        homePosition,
        homeRotation,
        homeScale,
      }
    })
  }
  follow() {
    for (const p of this.parts) {
      const q = new T.Quaternion().copy(p.body!.rotation()),
        parent = p.node.parent!
      const origin = new V(0, -p.offset, 0)
        .applyQuaternion(q)
        .add(p.body!.translation())
      p.node.position.copy(parent.worldToLocal(origin))
      p.node.quaternion.copy(
        parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(q),
      )
      p.node.updateMatrixWorld()
    }
    if (this.droppedHands.length) {
      const inverse = this.model.getWorldQuaternion(new T.Quaternion()).invert()
      for (const { hand, fore, offset, rotation } of this.droppedHands) {
        const body = fore.body!,
          q = new T.Quaternion().copy(body.rotation())
        hand.position.copy(
          this.model.worldToLocal(
            offset.clone().applyQuaternion(q).add(body.translation()),
          ),
        )
        hand.quaternion.copy(inverse).multiply(q).multiply(rotation)
        hand.updateMatrixWorld(true)
      }
    }
  }
  reset() {
    for (const { hand, homePosition, homeRotation, homeScale } of this
      .droppedHands) {
      this.gun.add(hand)
      hand.position.copy(homePosition)
      hand.quaternion.copy(homeRotation)
      hand.scale.copy(homeScale)
    }
    this.droppedHands.length = 0
    for (const p of this.parts) {
      if (p.body) this.world.removeRigidBody(p.body)
      p.node.position.copy(p.rest)
      p.node.quaternion.identity()
      p.body = undefined
      p.collider.setEnabled(true)
    }
    this.model.position.set(this.x, 0, this.z)
    this.model.rotation.y = 0
    this.gun.visible = true
    this.reloadBlend = this.aimPitch = 0
    this.hp = 100
    this.hurt = 0
    this.motionTime = undefined
    this.motionBlend = 0
    this.jumpCycle = -1
    this.resetLocomotion()
    this.pose(0)
  }
}
