import { Matrix4, Object3D, Quaternion, Vector3 } from 'three'

type Point = readonly [number, number, number]
type Mount = {
  origin: Point
  towardElbow: Point
  across: Point
}

// The dorsal axis and heel of the hand vary with the type of grip. All
// vectors are model local, never world up. A paired pistol mirrors X.
export const wristMounts = {
  pistol: {
    origin: [2.4, -1.15, 6.35],
    towardElbow: [0.19, -0.48, 0.86],
    across: [0, 0.87, 0.49],
  },
  stock: {
    origin: [4.1, -1.16, 5.94],
    towardElbow: [0.29, -0.45, 0.84],
    across: [0, 0.87, 0.49],
  },
  brace: {
    origin: [-5.25, -2.16, 4.52],
    towardElbow: [-0.23, -0.47, 0.85],
    across: [0, -0.87, -0.49],
  },
  cradle: { origin: [0, 0, 0], towardElbow: [0, 0, 1], across: [1, 0, 0] },
} as const satisfies Record<string, Mount>

const bendLimit = Math.tan((28 * Math.PI) / 180)

// The elbow is a pole target. If following it would fold the cuff back
// over the fingers, move the elbow with the palm. Transport the broad axis
// by the same shortest rotation so an overhead view can't flip the glove.
export class Wrist {
  private axis = new Vector3()
  private side = new Vector3()
  private normal = new Vector3()
  private toElbow = new Vector3()
  private orientation = new Quaternion()
  private swing = new Quaternion()
  private basis = new Matrix4()
  fit(
    arm: Object3D,
    hand: Object3D,
    elbow: Vector3,
    mount: Mount,
    basis?: Object3D,
  ) {
    const mirror = hand.scale.x < 0
    const origin = arm.position
    if (basis) origin.copy(basis.position)
    else origin.fromArray(mount.origin)
    origin
      .multiply(hand.scale)
      .applyQuaternion(hand.quaternion)
      .add(hand.position)
    this.orientation.copy(hand.quaternion)
    if (basis) this.orientation.multiply(basis.quaternion)
    const axis = this.axis.fromArray(mount.towardElbow)
    const side = this.side.fromArray(mount.across)
    if (mirror) {
      axis.x *= -1
      side.y *= -1
      side.z *= -1
    }
    axis.applyQuaternion(this.orientation).normalize()
    side.applyQuaternion(this.orientation)
    side.addScaledVector(axis, -side.dot(axis)).normalize()
    const aim = this.toElbow.subVectors(elbow, origin)
    const reach = aim.length()
    aim.normalize()
    const axial = aim.dot(axis)
    aim.addScaledVector(axis, -axial)
    const radial = aim.length()
    aim.multiplyScalar(
      Math.min(1 / Math.max(0.32, axial), bendLimit / Math.max(radial, 1e-6)),
    )
    aim.add(axis).normalize()
    side.applyQuaternion(this.swing.setFromUnitVectors(axis, aim))
    this.normal.crossVectors(side, aim)
    arm.quaternion.setFromRotationMatrix(
      this.basis.makeBasis(side, aim, this.normal),
    )
    arm.scale.set(1, Math.min(1.42, Math.max(1, reach / 32)), 1)
  }
}
