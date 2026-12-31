import * as T from 'three'
import {
  group,
  skin,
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
    // Rounded glove cap in physical space. Phalanges have different
    // lengths, so a fixed taper over two whole rings produced sharp tips.
    const tipRadius = r * 0.88
    const center = curve.getPoint(i / n)
    const cap = Math.max(
      0,
      1 - center.distanceTo(pts[pts.length - 1]) / tipRadius,
    )
    const radius =
      r *
      (1 - (0.12 * i) / n) *
      (i % 8 === 0 ? 0.965 : 1) *
      Math.sqrt(Math.max(0.001, 1 - cap * cap))
    for (let a = 0; a < 12; a++) {
      const ang = (a * Math.PI) / 6
      const pt = center
        .clone()
        .addScaledVector(frames.normals[i], radius * Math.cos(ang))
        .addScaledVector(frames.binormals[i], radius * Math.sin(ang) * 0.89)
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
  const cut = (n - (p.name === 'left2' ? 10 : 7)) * 12 * 6
  g.setIndex(idx)
  g.computeVertexNormals()
  // Split on one complete ring so the glove fabric and textured tip share joint weights.
  const tip = g.clone()
  tip.setIndex(idx.slice(cut))
  g.setIndex(idx.slice(0, cut))
  const o = new T.SkinnedMesh(g, leather)
  // Continuous full-finger gloves, rather than isolated bright skin tips.
  // Deliberate slightly different finish at the fingertips gives depth
  // without interrupting the hand silhouette during phone-sized animation.
  const end = new T.SkinnedMesh(tip, rubber)
  p.add(end)
  p.add(o)
  p.updateWorldMatrix(true, true)
  o.bind(new T.Skeleton(bones))
  end.bind(o.skeleton)
  // Raised rubber ridges over each flexion crease.
  for (let i = 1; i * 8 < cut / 72; i++) {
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
      const s = x * 0.31
      finger(p, 'digit' + i, 1.03 - i * 0.06, [
        [x, -0.12, -4],
        [x + s * 0.52, 0.07 - i * 0.25, -4 - len * 0.42],
        [x + s, -1.05 - i * 1.06, -4 - len * 0.72 + i * 0.21],
        [x + s * 0.92, -2.95 - i * 1.08, -4 - len * 0.79 + i * 0.94],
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
      [6.18, -1.95, -2.39],
      [6.05, -2.32, -5.18],
    ])
    box(palm, rubber, 0, 2.02, 0.58, 5.48, 0.46, 3.45, 0.21)
    for (let i = -1; i <= 1; i++)
      box(palm, cloth, i * 1.35, 2.27, 0.58, 0.94, 0.18, 2.6, 0.08).rotation.y =
        -0.2
  } else {
    // Reinforced metacarpal panel on the back of the knife glove.
    along(palm, leather, 0, [
      [-4.3, 0.54, 1.44, 4.24],
      [-3.4, 0.85, 2.25, 4.33],
      [-0.2, 1.04, 2.72, 4.39],
      [2.5, 1.02, 2.48, 4.15],
      [4.3, 0.64, 1.48, 3.55],
    ])
    for (const s of [-1, 1])
      line(
        palm,
        rubber,
        0.066,
        [4.96, s * 1.41, -3.3],
        [5.29, s * 1.89, -0.42],
        [4.99, s * 1.84, 2.39],
        [4.05, s * 1.21, 4.16],
      )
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
  along(palm, leather, -1, [
    [-1, 1.4, 2.6, -4],
    [1.5, 2.14, 3, -3.5],
    [3.77, 2.47, 2.58, -3.27],
    [5.34, 2, 2, -3.09],
  ])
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
    // Taper the thumb web up to the backstrap. A pistol fills the pocket
    // above the thumb; a long grip needs room for the wrist below the stock.
    const pistol = id === 1
    along(
      base,
      leather,
      0,
      [
        [2.67, 1.19, 2.88, 2.71, -0.13],
        [3.23, 1.96, 3.54, 2.43, -0.29],
        [4.1, 2.89, 3.73, 1.88, -0.47],
        [4.83, 3.11, 3.77, 1.68, -0.46],
        [5.66, 3.18, 3.41, 1.71, -0.26],
        [6.91, 2.69, 2.64, 1.96, 0.14],
      ],
      0.86,
    )
    along(
      base,
      leather,
      2.13,
      [
        [1.32, 0.42, 0.69, -2.36],
        [2.46, 0.75, 1.24, -2.21],
        [3.36, 1.12, 1.72, -1.69],
        [4.21, 2.15, pistol ? 2.54 : 1.88, -0.64, pistol ? -0.34 : 0.14],
        [4.91, 2.76, pistol ? 2.7 : 2.08, 0.32, pistol ? -0.25 : 0.16],
        [5.58, 2.34, 1.91, 0.37, 0.11],
        [6.74, 1.62, 1.19, 0.84, 0.59],
      ],
      0.83,
    )
    // The seams run along the padded thenar and curve into the wrist cuff.
    line(
      base,
      rubber,
      0.065,
      [-2.81, 2.37, 2.22],
      [-2.62, 1.65, 3.48],
      [-2.34, 0.73, 4.58],
      [-1.28, -0.35, 5.65],
      [-0.89, -1.54, 6.42],
    )
    line(
      base,
      thread,
      0.045,
      [-2.82, 2.65, 2.2],
      [-2.72, 1.89, 3.48],
      [-2.41, 0.94, 4.58],
      [-1.34, -0.16, 5.65],
      [-1, -1.31, 6.42],
    )
    finger(p, 'digit0', 0.98, [
      [3.04, 2.65, -1.04],
      [2.37, 3.28, -4.52],
      [0.45, 3.22, -5.07],
      [-1.32, 3.06, -4.33],
    ])
    for (let i = 1; i < 4; i++) {
      const y = 2.58 - i * 1.98,
        z = -3.62 + i * 0.31
      finger(p, 'digit' + i, 1.15 - 0.056 * i, [
        [3.16, y, -1.19],
        [1.89, y, z + 0.12],
        [-1.76, y, z - 0.12],
        [-2.46, y - 0.11, z + 3.4],
      ])
    }
    finger(p, 'thumb', 1.07, [
      [0.76, 2.31, 4.29],
      [-1.82, 2.94, 3.5],
      [-2.75, 3.54, 1.2],
      [-2.44, pistol ? 4.84 : 3.69, -2.09],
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
  loft(
    p,
    leather,
    [
      [-3, 2.38, 2.1],
      [-1.3, 3.38, 2.68],
      [0.2, 3.65, 2.81],
      [2, 3.46, 2.86],
      [4.4, 3.56, 2.91],
      [5.3, 3.71, 3.04],
    ],
    24,
  )
  loft(
    p,
    rubber,
    [
      [4.94, 3.76, 3.09],
      [5.46, 3.83, 3.18],
      [5.86, 3.78, 3.1],
    ],
    24,
  )
  // The retainer wraps the wrist on an ellipse. The tab, piping and
  // contrasting stitches follow the curve so they never float off the cuff.
  loft(
    p,
    rubber,
    [
      [0.72, 3.54, 2.85],
      [0.9, 3.75, 3.03],
      [1.13, 3.83, 3.09],
      [3.99, 3.84, 3.11],
      [4.18, 3.76, 3.05],
      [4.31, 3.57, 2.93],
    ],
    28,
  )
  const wrap = (a: number, y: number, d = 0) => [
    (3.8 + d) * Math.sin(a),
    y,
    -(3.08 + d) * Math.cos(a),
  ]
  for (const y of [1.32, 3.74]) {
    const edge = Array.from({ length: 11 }, (_, i) =>
      wrap(i * 0.31 - 1.55, y, 0.055),
    )
    line(p, leather, 0.073, ...edge)
    for (let i = 0; i < 15; i++) {
      const a = i * 0.146 - 1.02
      const pt = wrap(a, y, 0.126)
      box(p, thread, pt[0], pt[1], pt[2], 0.275, 0.056, 0.059, 0).rotation.y =
        -a
    }
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const a = side * (0.68 + j * 0.136)
      const [x, y, z] = wrap(a, 2.53, 0.1)
      box(p, leather, x, y, z, 0.27, 1.71, 0.16, 0.071).rotation.y = -a
    }
    const a = side * 0.51
    line(
      p,
      leather,
      0.067,
      wrap(a, 1.41, 0.054),
      wrap(a, 2.56, 0.091),
      wrap(a, 3.64, 0.054),
    )
  }
  for (let j = 0; j < 3; j++) {
    const y = 1.99 + j * 0.522
    line(
      p,
      leather,
      0.086,
      wrap(-0.33, y + 0.14, 0.079),
      wrap(0, y - 0.09, 0.09),
      wrap(0.33, y + 0.14, 0.079),
    )
  }
  // A narrow wrist gap, then a soft uniform sleeve with asymmetric fold
  // stations. Keep the existing wrist origin and outer elbow length.
  loft(
    p,
    skin,
    [
      [4.3, 3.41, 2.77],
      [6.1, 3.45, 2.81],
      [8.6, 3.76, 3.07],
      [10.4, 4.04, 3.31],
    ],
    28,
  )
  const folds = loft(
    p,
    cloth,
    [
      [7.34, 3.88, 3.31],
      [7.74, 4.05, 3.62],
      [8.52, 4.15, 3.59],
      [9.17, 4.26, 3.63],
      [9.47, 4.35, 3.75],
      [10.23, 4.27, 3.68],
      [10.47, 4.16, 3.61],
      [10.89, 4.45, 3.84, 0.12, -0.08],
      [11.4, 4.7, 4.06, 0.12, -0.08],
      [11.98, 4.56, 3.97, 0.05, 0.09],
      [12.4, 4.44, 3.84, 0.04, 0.1],
      [13.07, 4.89, 4.27, 0.04, 0.1],
      [14.2, 4.71, 4.08, 0.04, 0.1],
      [14.93, 4.55, 3.94, -0.09, 0.04],
      [15.61, 4.91, 4.26, -0.18, 0.04],
      [16.65, 5.24, 4.63, -0.16, 0.06],
      [17.71, 5.14, 4.45, -0.22, 0.09],
      [18.54, 5.03, 4.36, -0.16, 0.08],
      [19.9, 5.55, 4.98, 0.16],
      [21.03, 5.39, 4.91, 0.29, -0.06],
      [22.2, 5.25, 4.72, 0.3, -0.14],
      [23.36, 5.68, 5.1, 0.17, -0.07],
      [24.7, 5.92, 5.43, 0.23],
      [27.2, 5.73, 5.39, 0.03, 0.14],
      [29.6, 6.24, 5.86, -0.1],
      [33, 6.5, 6.18],
    ],
    32,
    0.94,
  ).geometry
  // Bias the folds across the sleeve, offset under the inside elbow.
  const pos = folds.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const a = Math.atan2(z, x)
    const mask = Math.max(0, Math.min(1, (y - 8.5) * 0.49, (33 - y) * 0.23))
    const offset =
      mask * (0.93 * Math.sin(a + y * 0.25) + 0.38 * Math.cos(2 * a - y * 0.29))
    const wrinkle =
      mask *
      (0.037 * Math.sin(a * 4 - y * 0.57) + 0.024 * Math.sin(7 * a + 0.32 * y))
    pos.setXYZ(i, x * (1 + wrinkle), y + offset, z * (1 + wrinkle))
  }
  folds.computeVertexNormals()
  // Subtle double-fold cuff, rather than a hard segmented wrist cylinder.
  loft(
    p,
    cloth,
    [
      [7.12, 3.85, 3.35],
      [7.24, 4.01, 3.54],
      [7.5, 4.07, 3.59],
      [7.71, 4.15, 3.66],
      [7.91, 4.08, 3.65],
      [8.46, 4.27, 3.72],
      [8.63, 4.18, 3.62],
    ],
    28,
  )
  for (const s of [-1, 1]) {
    line(
      p,
      thread,
      0.055,
      [s * 3.06, 9.05, 2.24],
      [s * 3.39, 13.5, 2.81],
      [s * 3.87, 19.9, 3.25],
      [s * 4.14, 24.7, 3.68],
      [s * 4.47, 29.6, 4.05],
      [s * 4.62, 33, 4.33],
    )
  }
}

// Palm cradling the swept, horizontal wrist of a sporting stock. The
// finger pads wrap under the comb, independent of the vertical pistol fist.
export function stockHand(p: Obj) {
  const palm = group(p, 'palm')
  along(
    palm,
    leather,
    0,
    [
      [-2.9, 0.61, 1.08, 2.77, 0.2],
      [-2.15, 1.23, 1.95, 2.94, 0.09],
      [0.15, 1.73, 2.72, 3.21, -0.08],
      [2.41, 1.82, 2.62, 3.4, -0.14],
      [4.23, 1.56, 2.16, 3.74, -0.36],
      [5.95, 1.5, 1.75, 4.14, -0.94],
    ],
    0.87,
  )
  // The thumb pad transitions continuously into the cuff below the comb.
  along(
    palm,
    leather,
    1.39,
    [
      [-1.19, 0.58, 0.67, 2.27],
      [0.23, 1.39, 1.13, 2.26],
      [1.83, 1.86, 1.51, 2.15],
      [3.87, 1.61, 1.72, 2.98, 0.54],
      [5.54, 1.26, 1.24, 3.81, 1.19],
    ],
    0.87,
  )
  // Thumb saddle across the back of the stock.
  along(palm, leather, 2.05, [
    [-1.6, 0.62, 0.51, 2.3],
    [0, 1.49, 0.89, 2.05],
    [2.35, 1.92, 1.12, 1.79],
    [3.83, 1.17, 0.77, 2.24],
  ])
  finger(p, 'thumb', 1.09, [
    [2.68, 1.51, 2.74],
    [0.36, 2.32, 1.47],
    [-1.95, 2.03, -0.57],
    [-2.25, 1.39, -3.04],
  ])
  finger(p, 'digit0', 0.95, [
    [2.94, 0.2, -1.96],
    [2.25, -0.36, -5.52],
    [0.63, -0.52, -7.39],
    [-0.81, -0.43, -7.02],
  ])
  for (let i = 1; i < 4; i++) {
    const z = (i - 2) * 1.99 - 0.28
    finger(p, 'digit' + i, 1.1 - 0.05 * i, [
      [3.27, -1.21, z],
      [1.68, -2.62, z - 0.14],
      [-0.98, -2.51, z - 0.24],
      [-2.29, -0.61, z - 0.17],
    ])
    guard(palm, 4.29, -0.98, z, -1.95)
  }
  for (const z of [-1.44, 0.68, 2.62]) {
    line(
      palm,
      rubber,
      0.085,
      [3.45, 1.74, z],
      [4.58, 1.04, z + 0.12],
      [4.92, -0.42, z + 0.23],
    )
  }
}
