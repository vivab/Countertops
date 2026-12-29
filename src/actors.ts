import { grips } from './grips'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Kit } from './models'
import { clamp } from './simulation'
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
  if (
    name.endsWith('Shin') ||
    name.endsWith('Fore') ||
    name.endsWith('Arm')
  ) {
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
  world.createImpulseJoint(
    R.JointData.spherical(localA, localB),
    a,
    b,
    true,
  )
}
export class Actor {
  details: T.Mesh[] = []
  model: T.Object3D
  parts: Part[] = []
  hp = 100
  hurt = 0
  weapon: number
  hands: T.Object3D[] = []
  gun: T.Object3D
  constructor(
    make: Kit,
    scene: T.Scene,
    public world: R.World,
    ct: boolean,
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
    return this.model.getObjectByName(name)!
  }
  animate(time: number, moving: boolean, eye: T.Vector3, low: boolean) {
    if (this.hp <= 0) {
      this.follow()
      return
    }
    const walk = moving ? (this.x < 0 ? 0.58 : 1) : 0
    const phase = time * (this.x < 0 ? 1.8 : 2.55)
    const air = walk ? Math.max(0, 1 - (((time % 6) - 3) * 2) ** 2) : 0
    this.model.position.set(
      this.x + walk * 1.35 * Math.sin(phase),
      air * 0.84,
      this.z,
    )
    this.model.rotation.y = walk * Math.cos(phase) * 1.25
    const detail =
      this.model.position.distanceToSquared(eye) < (low ? 100 : 320)
    for (const mesh of this.details) mesh.visible = detail
    this.pose(
      time,
      walk * Math.abs(Math.cos(phase)),
      time * walk * 14,
      this.x > 0 ? Math.max(0, Math.sin(time * 0.66 - 1)) * 0.72 : 0,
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
  pose(time: number, walk = 0, phase = 0, duck = 0, air = 0) {
    if (this.hp <= 0) {
      this.follow()
      return
    }
    const idle = Math.sin(time * 2.6)
    const head = this.node('head'),
      torso = this.node('spine')
    this.node('hips').position.y =
      92 - duck * 48 + walk * Math.abs(Math.sin(phase)) * 2
    torso.rotation.set(
      0.08 + 0.27 * duck + idle * 0.018 - this.hurt * 0.3,
      0.14,
      0.025 * idle,
    )
    head.rotation.set(-torso.rotation.x + 0.045, -0.12, -0.067)
    head.position.x = -1.6
    const pistol = this.weapon === 1
    const cycle = (time + (pistol ? 4 : 0)) % 10
    const reload =
      cycle >= 6 && cycle <= 8
        ? Math.sin(((cycle - 6) * Math.PI) / 2) ** 2
        : 0
    const shot =
      cycle < 0.5 ? Math.exp(-(cycle % (pistol ? 0.25 : 0.1)) * 25) : 0
    const transition = clamp(reload * 2.35)
    const pull = clamp((reload - 0.49) * 2)
    const base = grips[this.weapon]
    this.gun.position.set(
      pistol ? -2 : -8,
      (pistol ? 41 : 39) - reload * 8 + shot * 1.6 + idle * 0.4,
      (pistol ? 49 : 37) - shot * 2 - reload * (pistol ? 12 : 3),
    )
    const magazine = this.gun.getObjectByName('mag')!
    magazine.position.y = (pistol ? -2 : -1) - pull * 15
    this.gun.getObjectByName('bolt')!.position.z = shot * 3.6
    this.gun.rotation.set(
      (pistol ? 0.12 : 0.17) +
        shot * 0.12 +
        reload * (pistol ? 0.19 : -0.21) +
        duck * 0.19,
      Math.PI + (pistol ? -0.025 : 0.115) + reload * 0.21,
      -0.05 - reload * 0.43,
      'YXZ',
    )
    if (!this.local) {
      const [right, left] = this.hands
      right.position.fromArray(base.right)
      left.position.fromArray(base.left)
      if (!pistol) left.position.z = -23
      left.position.lerp(
        magazine.position
          .clone()
          .add(pistol ? new V(0, -4, 1) : new V(0, -8, -1)),
        transition,
      )
      left.position.x -= Math.sin(transition * Math.PI) * 8
      left.rotation.y = pistol ? 0 : -transition * 1.35
      this.reach(-1, right, base.trigger)
      this.reach(1, left, base.support)
    }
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
    this.model.updateMatrixWorld(true)
    for (const { node, offset, collider } of this.parts) {
      const q = node.getWorldQuaternion(new T.Quaternion())
      collider.setTranslation(
        new V(0, offset, 0)
          .applyQuaternion(q)
          .add(node.getWorldPosition(new V())),
      )
      collider.setRotation(q)
    }
  }
  damage(part: Part, amount: number, dir: T.Vector3) {
    if (this.hp <= 0 || this.local) return
    this.hp -= Math.round(
      amount *
        (part.zone === 'Голова' ? 4 : part.zone === 'Корпус' ? 1 : 0.72),
    )
    this.hurt = 1
    if (this.hp > 0) return
    this.gun.visible = false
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
        R.ColliderDesc.capsule(c.halfHeight(), c.radius())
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
      const parent = this.parts.find((a) => a.node === p.node.parent)
      if (parent?.body)
        jointFor(this.world, parent, p, p.node.getWorldPosition(new V()))
      if (part === p) b.applyImpulse(dir.clone().multiplyScalar(23), true)
    }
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
  }
  reset() {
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
    this.hp = 100
    this.hurt = 0
    this.pose(0)
  }
}
