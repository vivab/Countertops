import * as T from 'three'
import {
  group,
  box,
  loft,
  line,
  rubber,
  leather,
  cloth,
  thread,
  black,
  type Obj,
} from './mesh'
// One continuous skin per finger. Bind the rings either side of a joint to both phalanges.
function finger(p: Obj, name: string, r: number, path: number[][]) {
  const pts = path.map((a) => new T.Vector3(...a))
  const bones = pts.map((v, i) => {
    const b = new T.Bone()
    b.name = name + i
    b.position.copy(i ? v.clone().sub(pts[i - 1]) : v)
    return b
  })
  p.add(bones[0])
  for (let i = 1; i < bones.length; i++) bones[i - 1].add(bones[i])
  const curve = new T.CatmullRomCurve3(pts)
  const n = (pts.length - 1) * 8
  const frames = curve.computeFrenetFrames(n, false)
  const v: number[] = [],
    uv: number[] = [],
    si: number[] = [],
    sw: number[] = [],
    idx: number[] = []
  for (let i = 0; i <= n; i++) {
    const j = i / 8,
      k = Math.floor(j),
      f = j - k
    const radius =
      r *
      (1 - (0.18 * i) / n) *
      (i === n ? 0.05 : i === n - 1 ? 0.69 : i % 8 === 0 ? 0.91 : 1)
    for (let a = 0; a < 12; a++) {
      const ang = (a * Math.PI) / 6
      const pt = curve
        .getPoint(i / n)
        .addScaledVector(frames.normals[i], radius * Math.cos(ang))
        .addScaledVector(frames.binormals[i], radius * Math.sin(ang))
      v.push(...pt.toArray())
      uv.push(a / 12, i / n)
      si.push(k, Math.min(k + 1, pts.length - 1), 0, 0)
      sw.push(1 - f, f, 0, 0)
      const b = i * 12 + a,
        c = i * 12 + ((a + 1) % 12)
      if (i) idx.push(b - 12, c - 12, b, b, c - 12, c)
    }
  }
  const g = new T.BufferGeometry()
  for (const [key, data, size] of [
    ['position', v, 3],
    ['uv', uv, 2],
    ['skinWeight', sw, 4],
  ] as const)
    g.setAttribute(key, new T.Float32BufferAttribute(data, size))
  g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4))
  g.setIndex(idx)
  g.computeVertexNormals()
  const o = new T.SkinnedMesh(g, leather)
  p.add(o)
  p.updateWorldMatrix(true, true)
  o.bind(new T.Skeleton(bones))
  for (let i = 0; i < 2; i++) {
    const a = pts[i],
      b = pts[i + 1],
      dir = b.clone().sub(a)
    const pad = box(
      bones[i],
      rubber,
      0,
      0,
      0,
      r * 1.98,
      r * 1.91,
      dir.length() * 0.78,
      r * 0.52,
    )
    pad.position.copy(dir).multiplyScalar(0.48)
    pad.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), dir.normalize())
  }
}
export function hand(p: Obj, left: boolean, id: number) {
  const support = left && id === 0,
    blade = id === 2
  const base = group(p, 'palm')
  if (support) {
    loft(
      base,
      leather,
      [
        [-5, 1.35, 3.8, -1],
        [-4, 2.1, 4.4, -2],
        [-2, 1.8, 4.9, -3.3],
        [0.2, 1.18, 4.45, -3.55],
        [1.23, 0.76, 3.41, -3.48],
      ],
      20,
      0.7,
    )
    finger(p, 'thumb', 1.29, [
      [-4, -2, 3],
      [-3.73, 0.65, 1.25],
      [-3, 1.77, -1],
      [-2.15, 2.35, -4.55],
    ])
    for (let i = 0; i < 4; i++) {
      const z = i * 2.08 - 3.15
      finger(p, 'digit' + i, 1.12 - 0.06 * i, [
        [-2, -3.69, z],
        [1.48, -3.72, z],
        [3.16, -2.16, z],
        [3.1, 0.56 - i * 0.37, z - 0.35],
      ])
      box(base, rubber, -4.61, -2, z, 1.55, 3.35, 1.87, 0.75).rotation.z = -0.42
    }
    for (let i = 0; i < 4; i++) {
      const z = i * 2.08 - 3.15
      for (let j = 0; j < 3; j++) {
        box(
          base,
          leather,
          -5.27 + j * 0.19,
          -1.3 - j * 0.43,
          z,
          0.58,
          0.23,
          1.56,
          0.11,
        ).rotation.z = -0.42
      }
    }
    line(base, thread, 0.062, [-5, -1, 4], [-5.21, -0.37, 0], [-4.7, -0.09, -4])
  } else {
    const s = left ? -1 : 1,
      off = left ? 1 : 0
    loft(
      base,
      leather,
      [
        [-4, 1.35, 2.53, 2.3 * s, 1.94],
        [-3, 1.88, 3.06, 2.51 * s, 1.61],
        [0, 2, 3.51, 2.67 * s, 1.2],
        [3, 1.81, 3.6, 2.59 * s, 0.82],
        [4.32, 1.28, 2.6, 2.41 * s, 0.83],
      ],
      18,
      0.78,
    )
    for (let i = 0; i < 4; i++) {
      const y = 3 - i * 2.06,
        z = -(i === 0 && !blade && !left ? 4.8 : 2.99) + i * 0.24
      finger(p, 'digit' + i, 1.09 - 0.048 * i, [
        [3 * s, y, -1],
        [2.46 * s, y, z],
        [-0.38 * s, y, z - 0.32],
        [-(2.42 - i * 0.16) * s, y + 0.24, z + 1.25 + off],
      ])
      box(base, rubber, 4.13 * s, y, 0, 1.34, 1.83, 3.33, 0.63)
    }
    finger(p, 'thumb', 1.26, [
      [2 * s, 2.2, 3],
      [-0.6 * s, 3.6, 3.73],
      [-2.39 * s, 4, 2.74],
      [-2.92 * s, 4.34, -0.78],
    ])
  }
  box(
    base,
    cloth,
    support ? -4 : 0,
    -1,
    support ? 4.3 : 3.64,
    4,
    5.46,
    1.66,
    0.78,
  )
  for (let i = 0; i < 9; i++)
    box(
      base,
      thread,
      (support ? -5.7 : -1.6) + 0.4 * i,
      -2.84,
      support ? 5.12 : 4.48,
      0.21,
      0.08,
      0.08,
    )
}
// Wrist at origin. Local Y points toward the elbow.
export function sleeve(p: Obj) {
  loft(p, leather, [
    [-3, 2.6, 2.2],
    [0, 3.64, 2.88],
    [3, 3.83, 3.52],
    [7, 4.13, 3.8],
  ])
  loft(
    p,
    rubber,
    [
      [2, 4.12, 3.88],
      [2.3, 4.3, 4],
      [5.42, 4.39, 4.01],
      [5.76, 4, 3.91],
    ],
    24,
  )
  for (const y of [2.54, 5.14])
    for (let i = 0; i < 36; i++) {
      const a = (i * Math.PI) / 18
      box(
        p,
        thread,
        4.34 * Math.sin(a),
        y,
        4.02 * Math.cos(a),
        0.39,
        0.075,
        0.09,
      ).rotation.y = a
    }
  box(p, black, 0, 3.82, 4, 4.21, 2.29, 0.43, 0.21)
  for (let i = -1; i < 2; i++)
    box(p, thread, i * 0.72, 3.83, 4.28, 0.32, 1.13, 0.09).rotation.z = -0.44
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12
    const x = 4.3 * Math.sin(a),
      z = 4.05 * Math.cos(a)
    if (z < 3.25)
      box(p, leather, x, 3.85, z, 0.38, 1.77, 0.16, 0.08).rotation.y = a
  }
  for (const s of [-1, 1]) {
    const panel = box(p, leather, s * 3.1, -0.28, 1.57, 2.1, 4.35, 1.66, 0.47)
    panel.rotation.y = s * 0.77
    for (let i = 0; i < 4; i++)
      box(
        p,
        rubber,
        s * 3.59,
        -1.44 + i * 0.79,
        1.99,
        1.91,
        0.56,
        1.09,
        0.24,
      ).rotation.y = s * 0.77
  }
  const rows = [
    [5, 3.81, 3.61],
    [6, 4.38, 4],
  ]
  for (let i = 0; i < 9; i++)
    rows.push(
      [7 + i * 3, 5 + i * 0.27, 4.63 + i * 0.23],
      [8 + i * 3, 5.89 + i * 0.27, 5.34 + i * 0.23, 0.47 * Math.sin(i)],
      [9 + i * 3, 5.67 + i * 0.27, 5 + i * 0.23],
    )
  loft(p, cloth, rows, 18)
  loft(
    p,
    rubber,
    [
      [5.67, 4.54, 4.09],
      [6.03, 4.74, 4.48],
      [6.74, 4.81, 4.53],
      [7.38, 5.25, 4.98],
    ],
    22,
  )
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16
    box(
      p,
      leather,
      4.69 * Math.sin(a),
      6.48,
      4.46 * Math.cos(a),
      0.25,
      1.32,
      0.27,
      0.11,
    ).rotation.y = a
  }
  line(
    p,
    leather,
    0.085,
    [-3.4, 8, 4.37],
    [-3.8, 11, 4.16],
    [-4, 14, 4.67],
    [-4.2, 17, 4.81],
    [-4.22, 21, 5.15],
    [-4.82, 27, 5.48],
  )
}
