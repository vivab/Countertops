import { foreEnds } from './grip-contacts'
import * as T from 'three'

const vec = (x: number, y: number, z: number) => new T.Vector3(x, y, z)

// These are the joints of the relaxed hand exported in kit.glb. Only the
// rotations change at runtime. No scale or translation of a finger segment.
export class HandPose {
  readonly palm: T.Object3D
  readonly digits: T.Object3D[][]
  private readonly thumbRotations: T.Quaternion[] = []
  constructor(hand: T.Object3D) {
    this.palm = hand.getObjectByName('handBasis')!
    this.digits = Array.from({ length: 5 }, (_, i) =>
      Array.from({ length: 4 }, (_, j) =>
        hand.getObjectByName((i === 4 ? 'thumb' : 'digit' + i) + j)!,
      ),
    )
  }
  // Oppose the thumb in the plane of the grip. Targets express the
  // directions of its metacarpal and two phalanges in the palm frame.
  oppose(...path: T.Vector3[]) {
    const chain = this.digits[4]
    const parent = new T.Quaternion()
    for (let i = 0; i < 3; i++) {
      const delta = path[i + 1]
        .clone()
        .sub(path[i])
        .normalize()
        .applyQuaternion(parent.clone().invert())
      const q = new T.Quaternion().setFromUnitVectors(
        chain[i + 1].position.clone().normalize(),
        delta,
      )
      this.thumbRotations[i] = q
      parent.multiply(q)
    }
  }
  wrapThumb(weight: number) {
    for (let j = 0; j < this.thumbRotations.length; j++)
      this.digits[4][j].quaternion
        .identity()
        .slerp(this.thumbRotations[j], weight)
  }
  knifeSocket() {
    const roll = -0.565,
      tilt = 0.112
    const x = vec(0, 0, 1),
      y = vec(Math.cos(roll), Math.sin(roll), 0),
      z = x.clone().cross(y)
    this.palm.quaternion.setFromRotationMatrix(
      new T.Matrix4().makeBasis(x, y, z),
    )
    this.palm.rotateY(tilt)
    this.palm.position
      .set(-0.1403, 3.3193, 6.9666)
      .applyQuaternion(this.palm.quaternion)
    this.oppose(
      vec(-2.26, -1.27, -3.16),
      vec(-2.8198, -3.965, -4.6393),
      vec(-2.629, -6.3178, -5.9358),
      vec(-2.0598, -7.2687, -8.0938),
    )
  }
  gripKnife(weight: number) {
    for (let i = 0; i < 4; i++) {
      const chain = this.digits[i]
      chain[0].rotation.set(
        -[0.921, 1.18585, 1.16905, 0.90449][i] * weight,
        [-0.03636, -0.00474, 0.00854, 0.03282][i] * weight,
        [0.09003, 0.00644, -0.08922, -0.1569][i] * weight,
        'ZXY',
      )
      chain[1].rotation.x = -[0.9222, 0.82475, 0.78541, 0.78005][i] * weight
      chain[2].rotation.x = -[0.82521, 0.94776, 0.88329, 0.76155][i] * weight
    }
    this.wrapThumb(weight)
  }
  private current = ''
  private readonly holds: T.Quaternion[][] = []
  // Solve the glove once in support-local space. Each joint aims the next
  // bone from its reached position so a wide shroud cannot stretch fingers.
  private contact(f: number, targets: T.Vector3[]) {
    const chain = this.digits[f]
    const inv = new T.Matrix4().copy(this.palm.matrix).invert()
    const dot = chain[0].position.clone(),
      parent = new T.Quaternion()
    this.holds[f] = targets.map((target, j) => {
      const v = chain[j + 1].position
      const dir = target
        .applyMatrix4(inv)
        .sub(dot)
        .normalize()
        .applyQuaternion(parent.clone().invert())
      const turn = new T.Quaternion().setFromUnitVectors(
        v.clone().normalize(),
        dir,
      )
      parent.multiply(turn)
      dot.add(v.clone().applyQuaternion(parent))
      return turn
    })
  }
  support(id: string, release: number, lever: number) {
    if (id !== this.current) {
      const [width, base, dz, bank, yaw, top, reach] = foreEnds[id]
      this.current = id
      const hand = this.palm
      hand.quaternion.setFromRotationMatrix(
        new T.Matrix4().makeBasis(vec(0, 0, -1), vec(0, -1, 0), vec(-1, 0, 0)),
      )
      hand.quaternion.premultiply(
        new T.Quaternion().setFromEuler(
          new T.Euler(0, 0.39 + yaw, bank, 'YZX'),
        ),
      )
      hand.rotateZ(-0.36)
      hand.position.set(0, 0, 8.29).applyQuaternion(hand.quaternion)
      hand.position.add(vec(-0.75, (base[1] + base[2]) * 0.5 - 1.9, dz))
      hand.updateMatrix()
      for (let f = 0; f < 4; f++) {
        const z = dz + (f - 1.5) * 1.99
        this.contact(f, [
          vec(width - 0.18, base[f] - 1.12, z),
          vec(width + 0.88, base[f] + 0.63, z - 0.11),
          vec(width + 0.57, base[f] + 3.09, z - 0.24),
        ])
      }
      this.contact(4, [
        vec(-width - 1.18, base[0] + 1, dz - 2.34),
        vec(-width - 1, top - 0.63, dz - reach + 0.7),
        vec(-width - 0.58, top, dz - reach - 1.88),
      ])
    }
    for (let i = 0; i < 5; i++) {
      const chain = this.digits[i]
      for (let j = 0; j < 3; j++)
        chain[j].quaternion
          .identity()
          .slerp(this.holds[i][j], 1 - release * (i === 4 ? 0.43 : 0.47))
      if (lever > 0) chain[1].rotateX(-0.42 * lever)
    }
  }
  // Position the fingertip from its own chain, independent of the current
  // world matrices (they are not updated until the end of the frame).
  indexTip() {
    const bones = this.digits[0]
    const tip = bones[3].position.clone()
    for (let i = 2; i >= 0; i--)
      tip.applyQuaternion(bones[i].quaternion).add(bones[i].position)
    return tip.multiply(this.palm.scale)
  }
  relax(time: number, slash: number, trace = 0) {
    for (let i = 0; i < 4; i++) {
      const f = this.digits[i]
      f[0].rotation.set(-0.07 * i - 0.27 * slash, 0, 0)
      f[1].rotation.x =
        -0.14 -
        0.125 * i -
        0.25 * slash +
        0.059 * Math.sin(time * 2.1 + i * 0.7)
      f[2].rotation.x = -0.09 - 0.048 * i
      // Extend the index and fold the remaining fingers in sequence.
      const bend = trace * (i === 0 ? -0.12 : 0.17 + 0.09 * i)
      f[0].rotation.x -= bend * 0.7
      f[1].rotation.x -= bend * 1.35
      f[2].rotation.x -= bend * 0.65
    }
    this.digits[4][0].rotation.x = -0.29 - 0.077 * slash + 0.22 * trace
  }
}
