import * as T from 'three'
import {
  group,
  along,
  mesh,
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
  // Raised rubber ridges over each flexion crease.
  for (let i = 1; i < 3; i++) {
    const dir = pts[i + 1]
      .clone()
      .sub(pts[i - 1])
      .normalize()
    const seam = mesh(
      bones[i],
      new T.TorusGeometry(r * (1 - i * 0.061) * 0.91, 0.053, 4, 12),
      rubber,
    )
    seam.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), dir)
  }
}
function guard(p: Obj, x: number, y: number, z: number, roll = 0) {
  const piece = group(p, 'guard', x, y, z)
  piece.rotation.z = roll
  box(piece, rubber, 0, 0, 0, 1.76, 0.86, 2.52, 0.41)
  for (const dz of [-0.57, 0, 0.57])
    box(piece, leather, 0, 0.42, dz, 1.31, 0.14, 0.23, 0.06)
}
function knifeHands(p: Obj, left: boolean) {
  const palm = group(p, 'palm')
  if (left) {
    // A relaxed, open counterbalancing hand, thumb on the radial side.
    along(palm, leather, 0, [
      [-5, 3.8, 1.32],
      [-3, 4.27, 1.83],
      [0, 4.1, 2.13],
      [3, 3.55, 2.25],
      [5, 3.11, 2.14],
    ])
    for (let i = 0; i < 4; i++) {
      const x = 3.09 - i * 2.03
      const len = [7.4, 8.2, 7.6, 6.1][i]
      const s = x * 0.42
      finger(p, 'digit' + i, 1.03 - i * 0.06, [
        [x, -0.12, -4],
        [x + s * 0.52, -0.65, -4 - len * 0.41],
        [x + s, -1.62 - i * 0.4, -4 - len * 0.76],
        [x + s, -3 - i * 0.6, -4 - len * 0.88 + i * 0.35],
      ])
      guard(palm, x * 0.93, 1.41, -3.6, -x * 0.07)
      line(
        palm,
        rubber,
        0.07,
        [x, 1.53, -3.4],
        [x * 0.86, 2.16, 0],
        [x * 0.74, 2.02, 3.3],
      )
    }
    finger(p, 'thumb', 1.33, [
      [2.1, -0.65, 2.4],
      [4.28, -1.4, 0.1],
      [6, -2.16, -2.39],
      [6.35, -3.4, -5.24],
    ])
    box(palm, rubber, 0, 2.02, 0.58, 5.48, 0.46, 3.45, 0.21)
    for (let i = -1; i <= 1; i++)
      box(palm, cloth, i * 1.35, 2.27, 0.58, 0.94, 0.18, 2.6, 0.08).rotation.y =
        -0.2
  } else {
    // Thumb toward guard, little finger at pommel. Handle passes through the fist on Z.
    along(palm, leather, 0, [
      [-4.8, 1.25, 2.03, 3.03, -0.31],
      [-3, 1.69, 2.86, 3.3, -0.08],
      [1, 1.89, 3.16, 3.33, 0.15],
      [3.6, 2.2, 3.09, 2.73, 0.54],
      [5.3, 2.74, 2.38, 1.57, 1.3],
      [6.45, 2.42, 1.9, 0.55, 1.48],
    ])
    for (let i = 0; i < 4; i++) {
      const z = -3.52 + i * 2.11
      finger(p, 'digit' + i, 1.22 - 0.048 * i, [
        [2.73, -1.22, z],
        [1.35, -2.91, z],
        [-1.95, -2.39, z + 0.09],
        [-2.59, 1.22 - i * 0.12, z + 0.31],
      ])
      for (let j = 0; j < 3; j++) {
        const patch = box(
          palm,
          rubber,
          -2.61,
          -1.34 + 0.42 * j,
          z,
          0.51,
          0.32,
          1.48 - i * 0.08,
          0.14,
        )
        patch.rotation.z = 0.13
      }
      guard(palm, 4.37, -1.4, z, -1.92)
    }
    along(palm, leather, 2.02, [
      [-3.61, 0.64, 0.73, 1.38],
      [-2.08, 1.87, 1.17, 1.45],
      [0.83, 2.59, 1.5, 1.21],
      [3, 2.14, 1.39, 1.63],
      [4.43, 1.12, 0.96, 2.17, 0.76],
    ])
    finger(p, 'thumb', 1.34, [
      [2.34, 1.93, 2.6],
      [0.26, 2.98, 1.04],
      [-1.86, 2.39, -1.1],
      [-2.58, 1.02, -4.41],
    ])
    line(
      palm,
      rubber,
      0.089,
      [1.34, 2.7, 2.24],
      [-0.44, 3.54, 0.46],
      [-2.29, 3.01, -1.19],
      [-3.29, 1.4, -3.81],
    )
    line(
      palm,
      rubber,
      0.085,
      [3.55, 2.76, -3],
      [3.67, 2.92, 1],
      [2.04, 1.94, 4],
    )
  }
}
function pistolSupport(p: Obj) {
  const palm = group(p, 'palm')
  loft(palm, leather, [
    [-6, 1.3, 2.63, -3.62, 0.65],
    [-4.62, 2.28, 3.66, -4.01, 0.26],
    [-1, 1.84, 4.26, -4.42, -0.33],
    [1.62, 1.66, 3.04, -4.07, -1],
    [2.59, 1.21, 2.3, -3.92, -1.43],
  ])
  for (let i = 0; i < 4; i++) {
    const y = 0.44 - i * 1.87,
      z = -5.43 + i * 0.42
    finger(p, 'digit' + i, 1.01 - i * 0.04, [
      [-4.39, y, -2.91],
      [-2.83, y, z + 0.45],
      [0.53, y, z - 0.1],
      [2.94 - i * 0.34, y + 0.23, z + 1.6],
    ])
    guard(palm, -5.66, y, -1.94, 1.65)
  }
  finger(p, 'thumb', 1.17, [
    [-4.92, 1.18, 0.52],
    [-4.26, 3.29, -2.22],
    [-2.36, 4.58, -5.14],
    [-1.96, 4.73, -8.12],
  ])
}
export function hand(p: Obj, left: boolean, id: number) {
  if (id === 2) return knifeHands(p, left)
  if (left && id === 1) return pistolSupport(p)
  const support = left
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
    loft(
      base,
      leather,
      [
        [-5, 1.19, 2.1, 2.83, 1.98],
        [-3.4, 1.82, 3.49, 3.04, 1.51],
        [0, 1.82, 4.27, 3.15, 0.85],
        [2.63, 1.6, 3.57, 3.11, 0.96],
        [3.74, 1.26, 2.84, 2.93, 1.07],
      ],
      20,
      0.8,
    )
    // Web bridges the backstrap, index alone enters the trigger guard.
    along(base, leather, 0, [
      [2.74, 1.26, 2.85, 2.74],
      [4.14, 2.95, 3.48, 1.98],
      [5.62, 3.08, 3.12, 1.79],
      [6.84, 2.7, 2.6, 2],
    ])
    finger(p, 'digit0', 0.98, [
      [3.04, 2.65, -1.04],
      [2.37, 3.28, -4.52],
      [0.45, 3.22, -5.07],
      [-1.32, 3.06, -4.33],
    ])
    for (let i = 1; i < 4; i++) {
      const y = 2.58 - i * 2.04,
        z = -3.62 + i * 0.31
      finger(p, 'digit' + i, 1.15 - 0.056 * i, [
        [3.16, y, -1.19],
        [1.89, y, z + 0.12],
        [-1.19, y, z - 0.09],
        [-2.39, y - 0.05, z + 3.46],
      ])
    }
    finger(p, 'thumb', 1.18, [
      [1.54, 2.44, 4.49],
      [-1.29, 2.61, 3.55],
      [-2.84, 2.95, 1.38],
      [-2.94, 2.86, -2.26],
    ])
    for (let i = 0; i < 4; i++) guard(base, 4.44, 2.7 - i * 1.94, -0.77, -1.6)
    return
  }
  along(base, leather, -2, [
    [2.51, 1.48, 1.62, -3.67],
    [4.1, 2.39, 2.14, -4],
    [6, 2.67, 2.32, -5.29],
  ])
  for (let i = 0; i < 9; i++)
    box(base, thread, -5.7 + i * 0.36, 0.07, 4, 0.21, 0.08, 0.08)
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
      [7 + i * 3, 5.15 + i * 0.27, 4.82 + i * 0.23],
      [8 + i * 3, 5.49 + i * 0.27, 5.12 + i * 0.23, 0.27 * Math.sin(i)],
      [9 + i * 3, 5.67 + i * 0.27, 5 + i * 0.23],
    )
  const sleeve = loft(p, cloth, rows, 32)
  const pos = sleeve.geometry.getAttribute('position')
  // Spiral compression folds converge towards the inside of the elbow.
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      y = pos.getY(i)
    const a = Math.atan2(x, z)
    const crease =
      Math.sin(3 * a + 0.53 * y) + 0.55 * Math.cos(5 * a - 0.61 * y)
    const bulge =
      1 +
      Math.min(1, (y - 5) / 6) *
        (0.051 * crease + 0.028 * Math.sin(7 * a + 0.23 * y))
    pos.setXYZ(i, x * bulge, y + 0.62 * Math.sin(a + y * 0.73), z * bulge)
  }
  sleeve.geometry.computeVertexNormals()
  for (const s of [-1, 1]) {
    const ribbon = [
      [s * 2.25, 8, 4.69],
      [s * 2.63, 13, 4.86],
      [s * 2.95, 19, 5.51],
      [s * 3.4, 25, 5.8],
      [s * 3.43, 31, 6.43],
    ]
    line(p, leather, 0.118, ...ribbon)
    line(
      p,
      thread,
      0.045,
      ...ribbon.map(([x, y, z]) => [x - s * 0.19, y, z + 0.07]),
    )
  }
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
