import * as T from 'three'
import {
  mat,
  mesh,
  group,
  steel,
  black,
  edge,
  wood,
  rubber,
  rod,
  line,
  along,
  loft,
  box,
  gold,
  pi,
  type Obj,
} from './mesh'
function trigger(p: Obj) {
  line(p, steel, 0.23, [0, -2, -1], [0, -5, -1.7], [0, -5.2, -6.2], [0, -2, -7])
  line(
    group(p, 'trigger', 0, -2, -3),
    black,
    0.27,
    [0, 0, 0],
    [0, -1.4, 0.4],
    [0, -2.4, -0.5],
  )
}
export function ak(p: Obj) {
  box(p, steel, 0, 0, -8, 3.54, 4.2, 25, 0.22)
  along(
    p,
    steel,
    1.9,
    [
      [-20, 1.7, 1.35],
      [-16, 1.8, 1.65],
      [1, 1.8, 1.6],
      [3.6, 1.65, 1.4],
      [4.4, 1.5, 0.9],
    ],
    0.82,
  )
  for (const z of [-17, -11, -5, 1])
    along(
      p,
      steel,
      1.95,
      [
        [z - 0.28, 1.82, 1.57],
        [z, 1.9, 1.72],
        [z + 0.28, 1.82, 1.57],
      ],
      0.85,
    )
  box(p, black, 0, 2.1, 4.25, 1.45, 1.14, 1, 0.19)
  box(p, edge, 0, 2.2, 4.8, 1, 0.62, 0.12)
  for (const s of [-1, 1]) {
    box(p, black, s * 1.78, 1.24, -8, 0.14, 0.15, 23)
    box(p, black, s * 1.78, -0.56, -12, 0.22, 1.27, 5, 0.11)
    for (const z of [-19, -17, -7, -3, 2, 3.4])
      rod(p, black, 1.78 * s, 0.55, z, 0.38, 0.29, 'x')
    for (const z of [-18, -16, 1])
      rod(p, edge, 1.79 * s, -1.34, z, 0.26, 0.23, 'x')
    box(p, steel, s * 0.91, 4.67, -19, 0.5, 1.18, 1.2)
    box(p, steel, s * 1.46, 3, -21, 0.51, 2, 5, 0.21)
  }
  box(p, black, 0, 3.85, -21.5, 2.3, 0.55, 6.6)
  for (let i = 0; i < 8; i++)
    box(p, edge, -0.69, 4.145, -20 - i * 0.58, 0.56, 0.05, 0.083)
  rod(p, steel, 0, 4.35, -22, 0.55, 3.9, 'x')
  // Stamped ribs and recessed fasteners on the visible receiver wall.
  box(p, black, -1.82, -0.67, -4.73, 0.19, 0.85, 6.65, 0.085)
  box(p, steel, -1.95, -0.57, -4.73, 0.18, 0.38, 6.41, 0.07)
  for (const z of [-7, -2.62]) {
    rod(p, black, -2.07, -0.56, z, 0.34, 0.22, 'x')
    rod(p, edge, -2.19, -0.56, z, 0.17, 0.04, 'x', 6)
  }
  box(p, edge, -1.834, 1.19, -9, 0.045, 0.054, 12.61, 0.02)
  for (let i = 0; i < 3; i++)
    box(
      p,
      edge,
      -1.82,
      0.33,
      -14.5 - i * 0.36,
      0.08,
      0.56,
      0.14,
      0.026,
    ).rotation.x = 0.34
  const violet = mat('indigo', 0x604493, 0.46, 0.31)
  const cobalt = mat('cobalt', 0x355597, 0.54, 0.35)
  box(p, violet, -1.875, 0.48, -10, 0.086, 0.22, 6.83)
  box(p, cobalt, -1.875, 0.48, -15, 0.085, 0.22, 3.18)
  box(p, violet, -1.88, 2.32, -3, 0.086, 0.19, 1.82)
  box(p, violet, -1.96, -0.54, -11, 0.14, 0.72, 3.92)
  box(p, cobalt, -1.52, 2.95, -13.7, 0.34, 0.61, 4, 0.15).rotation.z = -0.49
  const bolt = group(p, 'bolt')
  rod(bolt, edge, 2, 2, -14, 0.38, 3, 'x')
  box(bolt, steel, 3.7, 2, -13.6, 0.64, 0.84, 2, 0.28)
  rod(bolt, black, 1.35, 2, -12, 0.56, 10)
  along(
    p,
    wood,
    -0.63,
    [
      [-40, 1.55, 1.4],
      [-39, 1.98, 1.79],
      [-36, 2, 1.9],
      [-30, 2.24, 2.17],
      [-27, 2.36, 2.38],
      [-25, 2, 2],
      [-21, 1.84, 1.95],
    ],
    0.64,
  )
  along(
    p,
    wood,
    2.12,
    [
      [-39, 1.42, 0.95],
      [-37, 1.67, 1.25],
      [-26, 1.69, 1.25],
      [-24, 1.38, 1.16],
    ].map((a) => a),
    0.84,
  )
  for (const z of [-24.4, -38.7, -40]) rod(p, black, 0, 2, z, 1.53, 0.85)
  for (let i = 0; i < 3; i++)
    box(p, black, 0, 1, -29 - i * 3.1, 3.32, 0.68, 2, 0.28)
  box(p, steel, 0, -0.4, -40, 3.85, 3.9, 1, 0.45)
  rod(p, black, 0, 0, -51, 0.89, 23)
  rod(p, steel, 0, -1.46, -49, 0.23, 21)
  rod(p, steel, 0, 2, -42, 1.12, 6)
  box(p, steel, 0, 1.2, -45.3, 1.8, 4, 2.3, 0.3).rotation.x = 0.45
  for (const [z, r, l] of [
    [-45, 1.21, 3],
    [-56, 1.13, 3],
    [-61, 1.11, 4],
    [-59, 1.2, 0.52],
  ])
    rod(p, steel, 0, 0, z, r, l)
  box(p, black, 0, 2, -56, 1.2, 4, 1.73)
  mesh(p, new T.TorusGeometry(1.05, 0.24, 8, 24), steel, 0, 4.6, -56)
  rod(p, black, 0, 4.1, -56, 0.16, 1.45, 'y')
  along(
    p,
    wood,
    -0.7,
    [
      [4, 1.6, 1.63],
      [8, 1.47, 1.83],
      [12, 1.61, 2.03],
      [15, 1.87, 2.21],
      [18, 1.91, 3.71, 0, 1],
      [32, 2.16, 5.35, 0, 2.1],
      [34, 2, 5.41, 0, 2.12],
    ],
    0.77,
  )
  box(p, black, 0, -2.8, 34, 4.41, 11, 1, 0.49)
  loft(
    p,
    wood,
    [
      [-13, 1.75, 2.53, 0, 3],
      [-12, 1.81, 2.59, 0, 3],
      [-5, 1.46, 2.25, 0, 0.8],
      [-1, 1.61, 2.54],
    ],
    16,
    0.64,
  )
  trigger(p)
  const mag = group(p, 'mag', 0, -1, -12)
  const rows = Array.from({ length: 10 }, (_, i) => {
    const a = 9 - i
    return [-a * 2.35, 1.35, 4, 0, -0.078 * a * a]
  })
  loft(mag, steel, rows, 16, 0.21)
  for (const s of [-1, 1])
    for (let i = -2; i <= 2; i++)
      line(
        mag,
        black,
        0.185,
        ...rows.map(([y, , , x, z]) => [s * 1.36, y, z + i * 1.43]),
      )
  for (const i of [0, 7])
    box(mag, black, 0, rows[i][0], rows[i][4], 3.09, 0.65, 8.34).rotation.x = i
      ? 0
      : 0.39
  rod(mag, gold, 0, 0.35, 0, 0.46, 6)
}
export function usp(p: Obj) {
  loft(
    p,
    rubber,
    [
      [-13, 1.59, 2.7, 0, 2.33],
      [-12, 1.7, 2.81, 0, 2.1],
      [-6, 1.63, 2.52, 0, 0.76],
      [-3, 1.57, 2.6],
      [-1, 1.65, 3.4],
    ],
    16,
    0.49,
  )
  for (let i = 0; i < 13; i++)
    box(p, black, 0, -6 - i * 0.46, 0.85 + i * 0.104, 3.34, 0.13, 4.25)
  box(p, rubber, 0, -1.57, -5.7, 3.1, 1.64, 17, 0.32)
  trigger(p)
  const mag = group(p, 'mag', 0, -2, 0)
  box(mag, steel, 0, -5.3, 1.06, 2.4, 10.8, 4, 0.28).rotation.x = -0.19
  box(mag, rubber, 0, -11, 2.25, 3.5, 1.03, 5.93, 0.34)
  const slide = group(p, 'bolt')
  along(
    slide,
    steel,
    0.45,
    [
      [-15.6, 1.47, 1.41],
      [-15, 1.56, 1.51],
      [3, 1.56, 1.51],
      [3.33, 1.4, 1.34],
    ],
    0.27,
  )
  for (const s of [-1, 1]) {
    for (let i = 0; i < 10; i++)
      box(
        slide,
        black,
        1.53 * s,
        0.36,
        2.7 - i * 0.39,
        0.16,
        2,
        0.22,
      ).rotation.x = 0.21
    box(slide, black, 0.95 * s, 2.18, 2.21, 0.85, 0.85, 1.58)
    rod(slide, gold, 0.93 * s, 2.22, 3, 0.18, 0.1)
    rod(p, steel, 1.61 * s, -1, 1.44, 0.58, 0.35, 'x')
  }
  box(slide, edge, 0, 0.14, 3.38, 2.83, 3.55, 0.51, 0.23)
  box(slide, black, 0, 0.14, 3.67, 1.28, 2.63, 0.24, 0.1)
  rod(slide, steel, 0, 0.9, 3.87, 0.53, 1.12, 'x')
  box(slide, black, 0, 0.74, 4.13, 1.14, 1.32, 0.59, 0.19).rotation.x = 0.31
  box(slide, black, 0, 2.15, -14, 0.44, 0.69, 1.05)
  box(slide, edge, 0.57, 1.97, -5.3, 1.63, 0.1, 3.35)
  rod(p, black, 0, 0.66, -15, 0.79, 4)
  const sil = group(p, 'sil', 0, 0.66, -16.55)
  box(sil, black, 0, 0, -8, 3.54, 3.77, 16, 0.71)
  for (let i = 0; i < 13; i++)
    rod(sil, steel, 0, 0, -0.45 - i * 0.29, 1.86, 0.19)
  rod(sil, steel, 0, 0, -15.73, 1.86, 0.34)
}
export function knife(p: Obj) {
  const blade = mat('satin', 0x828d97, 0.75, 0.32),
    polish = mat('honed', 0xdee6e9, 0.56, 0.18)
  rod(p, rubber, 0, 0, 0, 1.75, 12)
  for (let i = 0; i < 12; i++) rod(p, black, 0, 0, 5.5 - i * 0.92, 1.83, 0.43)
  box(p, steel, 0, 0, -6, 2.4, 7, 1.05, 0.51)
  rod(p, edge, 0, 0, 6, 1.9, 1)
  // Hard normals at the spine, fuller and cutting edge. Each cross-section
  // tapers independently so the point catches a narrow strip of light.
  const sections = [
    [-6.43, 1.77, -1.72, 0.34],
    [-8, 2.03, -2.02, 0.34],
    [-16.5, 2.03, -2.02, 0.32],
    [-20, 1.95, -1.52, 0.26],
    [-23, 1.27, -0.47, 0.17],
    [-26, 0.85, 0.83, 0.006],
  ]
  const facets = [
    [0, 0.5],
    [0.09, 1],
    [0.22, 1],
    [0.28, 0.61],
    [0.34, 1],
    [0.46, 1],
    [0.927, 0.23],
    [1, 0.035],
  ]
  for (const face of [-1, 1]) {
    const point = (i: number, j: number) => {
      const [z, top, bottom, width] = sections[i]
      const [t, x] = facets[j]
      return new T.Vector3(face * width * x, top + (bottom - top) * t, z)
    }
    for (let j = 0; j < facets.length - 1; j++) {
      const verts: number[] = [],
        uv: number[] = []
      for (let i = 0; i < sections.length - 1; i++) {
        const quad = [
          [i, j],
          [i, j + 1],
          [i + 1, j + 1],
          [i + 1, j],
        ]
        for (const k of face === 1 ? [0, 1, 2, 2, 3, 0] : [0, 3, 2, 2, 1, 0]) {
          const [a, b] = quad[k]
          const v = point(a, b)
          verts.push(v.x, v.y, v.z)
          uv.push(v.y * 0.23 + 0.5, -v.z * 0.05)
        }
      }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      g.computeVertexNormals()
      mesh(p, g, [edge, steel, black, edge, steel, blade, polish][j])
    }
  }
  // Cap the spine, tip and cutting edge for the rolled inspection pose.
  const cap = (profile: number[][], material: T.MeshStandardMaterial) => {
    const g = new T.BufferGeometry(),
      verts: number[] = [],
      uv: number[] = []
    for (let i = 1; i < profile.length; i++) {
      const pair = [profile[i - 1], profile[i]]
      for (const j of [0, 1, 2, 2, 1, 3]) {
        const [z, y, x] = pair[j >> 1]
        verts.push(j % 2 ? -x : x, y, z)
        uv.push(j % 2, z * 0.05)
      }
    }
    g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.computeVertexNormals()
    mesh(p, g, material)
  }
  cap(
    sections.map(([z, y, , x]) => [z, y, -0.5 * x]),
    edge,
  )
  cap(
    sections.map(([z, , y, x]) => [z, y, 0.035 * x]),
    polish,
  )
  cap(
    [
      [-26, 0.83, 0.006],
      [-26, 0.85, 0.006],
    ],
    polish,
  )
  for (let i = 0; i < 6; i++)
    rod(p, black, 0, 2.01, -8 - i * 0.66, 0.17, 0.46, 'x')
}
