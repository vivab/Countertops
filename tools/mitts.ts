import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  along,
  group,
  leather,
  line,
  loft,
  mat,
  rubber,
  skin,
  thread,
  type Mat,
  type Obj,
} from './mesh'

type XYZ = [number, number, number]
const nail = mat('nail', 0xc8907e, 0, 0.52)
const sides = 16
const { sin, cos, PI } = Math
const axisX: XYZ = [1, 0, 0],
  axisY: XYZ = [0, -1, 0]

// One palette of bones per hand. All five fingers share one draw per finish.
// The last ring of each section is also the first of the adjacent material,
// with identical joint weights, so the edge of the glove can't part on flex.
export class Mitt {
  private bones: T.Bone[] = []
  private parts = new Map<Mat, T.BufferGeometry[]>()
  constructor(private parent: Obj) {}
  finger(id: number, width: number, axis: XYZ, points: XYZ[], cut = 1.32) {
    const base = this.bones.length
    const path = points.map((p) => new T.Vector3(...p))
    for (const [j, v] of path.entries()) {
      const bone = new T.Bone()
      bone.name = (id === 4 ? 'thumb' : 'digit' + id) + j
      bone.position.copy(j ? v.clone().sub(path[j - 1]) : v)
      const parent = j ? this.bones[base + j - 1] : this.parent
      parent.add(bone)
      this.bones.push(bone)
    }
    const curve = new T.CatmullRomCurve3(path, false, 'catmullrom', 0.63)
    const lateral = new T.Vector3(...axis).normalize()
    const frame = (u: number) => {
      const p = curve.getPoint(u / 3),
        t = curve.getTangent(u / 3)
      const n = new T.Vector3().crossVectors(lateral, t).normalize()
      const b = new T.Vector3().crossVectors(t, n)
      return { p, n, b }
    }
    // A broad proximal phalanx, a raised cloth binding, then two fleshy
    // pads with the distal crease and a flattened, rounded nail bed.
    const tip = Math.min(0.51, (0.84 * width) / path[3].distanceTo(path[2]))
    const ring: (u: number, scale: number, a: number) => T.Vector3 = (
      u,
      scale,
      a,
    ) => {
      const { p, n, b } = frame(u)
      const top = cos(a),
        side = sin(a)
      const round = u < 1 ? 0.94 : 0.88
      const squash = (x: number) => Math.sign(x) * Math.abs(x) ** round
      const depth =
        top < 0 ? 1 : 0.93 - 0.078 * Math.max(0, Math.min(1, (u - 2) * 4))
      return p
        .addScaledVector(n, width * scale * depth * squash(top))
        .addScaledVector(b, width * scale * squash(side))
    }
    const radius = (u: number) => {
      const f = Math.max(0, 1 - (1 - u) / tip)
      return 0.793 * Math.sqrt(Math.max(0.00001, 1 - f * f))
    }
    const grid = (
      material: Mat,
      rows: number[][],
      steps: number,
      position: (u: number, s: number, f: number) => T.Vector3,
    ) => {
      const xyz: number[] = [],
        indices: number[] = [],
        weights: number[] = [],
        joints: number[] = [],
        uv: number[] = []
      for (const [row, [u, s]] of rows.entries()) {
        const j = u < 1.5 ? 1 : 2
        const w = T.MathUtils.smoothstep(u, j - 0.29, j + 0.29)
        for (let i = 0; i <= steps; i++) {
          const v = position(u, s, i / steps)
          xyz.push(v.x, v.y, v.z)
          uv.push(i / steps, u * 0.45)
          joints.push(base + j - 1, base + j, 0, 0)
          weights.push(1 - w, w, 0, 0)
          const k = row * (steps + 1) + i
          if (i && row)
            indices.push(
              k - steps - 2,
              k - steps - 1,
              k - 1,
              k - 1,
              k - steps - 1,
              k,
            )
        }
      }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      g.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4))
      g.setIndex(indices)
      g.computeVertexNormals()
      // The seam duplicates texture coordinates but shares a shading normal.
      if (steps === sides) {
        const normals = g.getAttribute('normal'),
          v = new T.Vector3(),
          b = new T.Vector3()
        for (let k = 0; k < normals.count; k += steps + 1) {
          v.fromBufferAttribute(normals, k)
            .add(b.fromBufferAttribute(normals, k + steps))
            .normalize()
          for (const j of [k, k + steps]) normals.setXYZ(j, v.x, v.y, v.z)
        }
      }
      if (!this.parts.has(material)) this.parts.set(material, [])
      this.parts.get(material)!.push(g)
    }
    const surface = (u: number, s: number, f: number) => ring(u, s, f * 2 * PI)
    grid(
      leather,
      [
        [0, 1.05],
        [0.16, 1.06],
        [0.35, 1],
        [0.49, 0.939],
        [0.6, 0.974],
        [0.67, 0.95],
        [0.77, 0.981],
        [0.82, 0.964],
        [0.855, 0.995],
        [0.9, 1.013],
        [0.94, 0.991],
        [1, 1.03],
        [1.09, 0.982],
        [cut - 0.105, 0.955],
        [cut - 0.08, 0.942],
      ],
      sides,
      surface,
    )
    grid(
      rubber,
      [
        [cut - 0.08, 0.942],
        [cut - 0.072, 0.994],
        [cut - 0.023, 0.994],
        [cut, 0.977],
        [cut, 0.811],
      ],
      sides,
      surface,
    )
    const pad: number[][] = [
      [cut, 0.811],
      [cut + 0.078, 0.846],
      [1.687, 0.875],
      [1.82, 0.83],
      [1.895, 0.835],
      [1.925, 0.79],
      [1.956, 0.835],
      [2, 0.872],
      [2.055, 0.851],
      [2.089, 0.789],
      [2.131, 0.819],
      [2.28, 0.808],
      [2.46, 0.794],
    ]
    for (let i = 0; i <= 6; i++) {
      const u = 1 - tip * (1 - sin((i * PI) / 12))
      if (u > 0.46) pad.push([2 + u, radius(u)])
    }
    grid(skin, pad, sides, surface)
    // The thin nail follows the skin's actual terminal cross sections.
    grid(
      nail,
      [
        [2.29, 0.19],
        [2.32, 0.49],
        [2.4, 0.615],
        [2.58, 0.644],
        [2.72, 0.6],
        [2.81, 0.46],
        [2.84, 0.23],
      ],
      8,
      (u, s, f) =>
        ring(u, (u < 2.46 ? 0.806 : radius(u - 2)) + 0.023, s * (2 * f - 1)),
    )
  }
  finish() {
    this.parent.updateWorldMatrix(true, true)
    const skeleton = new T.Skeleton(this.bones)
    for (const [material, parts] of this.parts) {
      const o = new T.SkinnedMesh(mergeGeometries(parts), material)
      o.name = this.parent.name + '-' + material.name
      this.parent.add(o)
      o.bind(skeleton)
    }
  }
}

// Canonical relaxed right hand, local wrist at the origin. +Y is the
// back of the hand, -Z is forward. Mirror once to get the left hand.
export function openHand(p: Obj, left: boolean) {
  const basis = group(p, 'handBasis')
  if (left) basis.scale.x = -1
  const palm = group(basis, 'palm')
  const digits = new Mitt(basis)
  // Smooth arch through the metacarpals. The knuckle line recedes
  // toward the little finger, and the heel swells into the wrist.
  const stations = [
    [-9.24, 2.38, 0.42, -0.95, 0.19],
    [-8.93, 3.54, 0.87, -0.39, 0.14],
    [-8.52, 3.98, 1.15, -0.06, 0.08],
    [-7.87, 4.14, 1.315, 0.04, 0.04],
    [-6.91, 4.12, 1.42, 0.09, 0.04],
    [-5.74, 4.01, 1.45, 0.07, 0.07],
    [-4.25, 3.85, 1.59, 0.01, 0.15],
    [-3.14, 3.68, 1.78, -0.04, 0.18],
    [-2, 3.46, 1.91, -0.09, 0.12],
    [-0.46, 3.21, 2.03, -0.08, 0.04],
    [0.57, 3.1, 2.11, -0.04, 0],
    [1.84, 2.89, 2.13, 0, 0],
  ]
  const base = along(palm, leather, 0, stations, 0.76)
  const pos = base.geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getY(i),
      depth = pos.getZ(i)
    const edge = Math.max(0, Math.min(1, (-z - 4) * 0.23))
    const cup = 0.033 * (x + 0.48) ** 2 * edge
    const lobe = depth > 0 ? 0.43 * Math.exp(-((z + 7.61) ** 2) * 0.79) : 0
    pos.setXYZ(
      i,
      x,
      z + edge * (0.061 * (x + 0.47) ** 2 + 0.066 * x),
      depth + cup + lobe,
    )
  }
  base.geometry.computeVertexNormals()
  // Thenar and hypothenar eminences, with a shallow hollow between.
  along(
    palm,
    leather,
    -1.05,
    [
      [-6.44, 0.14, 0.23, -2.61],
      [-5.76, 1.18, 0.74, -2.75],
      [-4.7, 1.84, 1.28, -2.55],
      [-3.34, 2, 1.52, -2.21],
      [-2.2, 1.97, 1.51, -1.81],
      [-0.53, 1.44, 0.94, -1.29],
    ],
    0.99,
  )
  along(
    palm,
    leather,
    -1.05,
    [
      [-7.3, 0.55, 0.49, 2.87],
      [-6.3, 1.18, 0.91, 2.56],
      [-4.88, 1.47, 1.08, 2.19],
      [-3.58, 1.41, 1.01, 1.91],
      [-1.95, 0.86, 0.81, 1.74],
      [-1, 0.61, 0.41, 1.47],
    ],
    1,
  )
  const lengths = [
    [-3.02, -8.22, 1.018, 3.38, 2.31, 2.18, -0.116],
    [-0.965, -8.69, 1.056, 3.74, 2.52, 2.29, -0.027],
    [1.102, -8.39, 1.004, 3.6, 2.29, 2.17, 0.063],
    [2.979, -7.56, 0.894, 2.93, 1.92, 1.93, 0.164],
  ]
  for (const [i, [x, z, r, a, b, c, splay]] of lengths.entries()) {
    const y = -0.033 * (x + 0.48) ** 2 - 0.02
    const point = (d: number, fall: number): XYZ => [
      x + splay * d,
      y - fall,
      z - d,
    ]
    digits.finger(
      i,
      r,
      axisX,
      [point(0, 0), point(a, 0.27), point(a + b, 0.71), point(a + b + c, 1.29)],
      1.29 + 0.031 * i,
    )
    // Separate flexible protectors over the heads of the metacarpals.
    along(
      palm,
      rubber,
      y + 0.85,
      [
        [z - 0.75, 0.31, 0.16, x],
        [z - 0.47, 0.71, 0.45, x],
        [z, 0.91, 0.68, x],
        [z + 0.66, 0.89, 0.73, x * 0.98],
        [z + 1.26, 0.74, 0.58, x * 0.95],
        [z + 1.61, 0.39, 0.45, x * 0.92],
      ],
      0.84,
    )
    for (const dy of [0, 0.38])
      line(
        palm,
        leather,
        0.056,
        [x - 0.56, y + 1.34, z + 0.16 + dy],
        [x, y + 1.535, z + 0.08 + dy],
        [x + 0.54, y + 1.36, z + 0.16 + dy],
      )
    line(
      palm,
      rubber,
      0.051,
      [x * 0.89, y + 1.36, z + 1.05],
      [x * 0.75, y * 0.51 + 1.416, -5],
      [x * 0.59, 1.54, -3.3],
      [x * 0.48, 1.84, -1],
    )
  }
  digits.finger(
    4,
    1.211,
    [0.51, 0.94, 0],
    [
      [-2.26, -1.27, -3.16],
      [-4.48, -1.89, -5.27],
      [-5.94, -2.46, -7.46],
      [-6.88, -3.11, -9.6],
    ],
    1.24,
  )
  for (const s of [-1, 1]) {
    line(
      palm,
      thread,
      0.026,
      [3.64 * s, 0.56, -6.8],
      [3.32 * s, 0.84, -4.87],
      [2.84 * s, 1.23, -3.44],
      [2.47 * s, 1.52, -1.02],
    )
    line(
      palm,
      rubber,
      0.052,
      [3.58 * s, 0.59, -6.8],
      [3.23 * s, 0.87, -4.87],
      [2.76 * s, 1.26, -3.44],
      [2.39 * s, 1.55, -1.02],
    )
  }
  digits.finish()
}
// A wide raked backstrap needs a deeper web and differently spaced knuckles
// than the compact pistols. Both hands use the pistol's existing wrist origins.
export function eagleHand(p: Obj, left: boolean) {
  const palm = group(p, 'palm')
  const digits = new Mitt(p)
  if (left) {
    // Supporting hand wraps around the outside of the shooting hand.
    loft(
      palm,
      leather,
      [
        [-6.12, 1.08, 1.57, -3.84, 0.51],
        [-5.47, 1.76, 2.7, -4.16, 0.19],
        [-3.61, 1.97, 3.54, -4.32, 0.15],
        [-1.85, 1.89, 3.99, -4.76, -0.07],
        [0.06, 1.77, 3.7, -4.88, -0.73],
        [1.54, 1.43, 2.82, -4.87, -1.47],
        [2.25, 0.78, 1.94, -4.96, -1.11],
      ],
      24,
      0.9,
    )
    along(
      palm,
      leather,
      -1.34,
      [
        [-0.84, 1.62, 2.79, -4.69],
        [1.54, 2.09, 3.17, -4.76],
        [3.43, 2.44, 2.84, -4.64, 0.24],
        [5.2, 1.96, 2.11, -4.54, 0.46],
      ],
      0.9,
    )
    digits.finger(
      4,
      1.13,
      [0, 1, 0.05],
      [
        [-5.11, 0.61, 0.8],
        [-4.87, 2.49, -2.61],
        [-3.65, 3.72, -5.51],
        [-3.11, 4.59, -8.51],
      ],
      1.4,
    )
    for (let i = 0; i < 4; i++) {
      const y = 1.29 - i * 1.918,
        z = -6.17 + i * 0.39
      digits.finger(
        i,
        1.017 - i * 0.037,
        [0, 1, 0],
        [
          [-4.62, y - 0.36, -2.86 + i * 0.27],
          [-3.32, y, z + 0.48],
          [0.09, y, z],
          [2.41 - i * 0.19, y + 0.13, z + 1.86],
        ],
      )
      along(
        palm,
        rubber,
        y,
        [
          [-4.42, 0.51, 0.5, -5.49],
          [-3.56, 0.69, 0.89, -5.86],
          [-2.65, 0.67, 0.91, -6.02],
          [-1.46, 0.41, 0.58, -6.12],
        ],
        0.85,
      )
    }
  } else {
    loft(
      palm,
      leather,
      [
        [-4.23, 0.86, 1.88, 2.92, 1.8],
        [-3.62, 1.21, 2.72, 2.99, 1.54],
        [-2.4, 1.52, 3.37, 3.23, 1.2],
        [-0.26, 1.6, 3.79, 3.39, 0.95],
        [1.73, 1.46, 3.84, 3.31, 0.41],
        [3.39, 1.24, 2.99, 3.06, 0.04],
        [4.19, 0.67, 2.07, 2.93, 0.24],
      ],
      24,
      0.9,
    )
    along(
      palm,
      leather,
      -0.11,
      [
        [2.15, 1.17, 2.68, 2.44],
        [3.19, 2.28, 3.36, 2.04],
        [4.23, 3.01, 3.82, 1.62],
        [5.19, 3.36, 3.48, 1.69, 0.13],
        [6.45, 3.14, 2.89, 1.87, 0.46],
        [7.56, 2.41, 2.01, 1.84, 0.52],
      ],
      0.88,
    )
    along(
      palm,
      leather,
      1.9,
      [
        [0.29, 0.42, 0.56, -2.63, -0.44],
        [1.69, 1.11, 1.26, -2.51, -0.66],
        [2.56, 1.38, 1.67, -2.23, -0.88],
        [3.53, 1.75, 2.08, -1.44, -0.64],
        [4.17, 2.23, 2.47, -0.67, -0.31],
        [5.21, 2.16, 2.42, -0.22, 0.13],
        [6.58, 1.67, 1.59, 0.48, 0.6],
        [7.06, 1.22, 1.01, 1.03, 0.86],
      ],
      0.93,
    )
    for (const [m, r, d] of [
      [rubber, 0.078, 0],
      [thread, 0.026, 0.13],
    ] as const) {
      line(
        palm,
        m,
        r,
        [-3.51, 2.54 + d, 1.96],
        [-3.46, 1.84 + d, 2.99],
        [-2.72, 1.43 + d, 4.24],
        [-2.14, 0.47 + d, 5.13],
        [-0.77, -0.56 + d, 6.41],
      )
    }
    digits.finger(
      4,
      1.146,
      [0.12, 1, 0.05],
      [
        [-0.52, 2.48, 4.57],
        [-2.51, 3.18, 2.69],
        [-2.76, 4.29, 0.21],
        [-2.54, 4.91, -2.42],
      ],
      1.35,
    )
    // Index pad rests just forward of the animated trigger.
    digits.finger(
      0,
      0.944,
      axisY,
      [
        [3.21, 3.03, -1.18],
        [2.72, 3.61, -4.31],
        [0.92, 3.56, -5.59],
        [-1.59, 3.44, -5.54],
      ],
      1.23,
    )
    for (let i = 0; i < 3; i++) {
      const y = 0.69 - i * 2.08,
        z = -3.71 + i * 0.43
      digits.finger(
        i + 1,
        [1.077, 1.016, 0.93][i],
        axisY,
        [
          [3.33, y - 0.23, -0.78 + i * 0.43],
          [2.32 - i * 0.113, y, z + 0.3],
          [-1.18 - i * 0.096, y - 0.02, z],
          [-2.71 + i * 0.047, y - 0.14, z + 3.06 - i * 0.32],
        ],
        1.203 + i * 0.023,
      )
    }
    for (let i = 0; i < 4; i++) {
      const y = 2.92 - i * 2.07
      along(
        palm,
        rubber,
        y,
        [
          [-2.91 + i * 0.36, 0.21, 0.46, 3.32],
          [-2.19 + i * 0.36, 0.64, 0.85, 3.91],
          [-1.51 + i * 0.36, 0.57, 0.91, 4.12],
          [-0.21 + i * 0.33, 0.41, 0.76, 4.33],
        ],
        0.83,
      )
    }
  }
  digits.finish()
}
