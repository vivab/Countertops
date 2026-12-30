// QASR's original screen props. Every contour and coordinate here serves the
// fictional first-person rig and paint style, not an actual equipment design.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

import { ak, usp, knife } from '../tools/weapons'
import { finishes as materials, shadeWeapon } from './weapon-finishes'

export type Point = [number, number, number]
export type Paint = 'shell' | 'dark' | 'metal' | 'trim' | 'lens'
export type Palette = Record<Paint, number>
export const neutral: Palette = {
  shell: 0x414347,
  dark: 0x303236,
  metal: 0x6d7074,
  trim: 0x555853,
  lens: 0x243b3d,
}
type Section = [number, number, number, number]
// Batch by finish rather than painted panel: at most four calls per rigid mesh.
export class Sculpt {
  private bins: T.BufferGeometry[][] = materials.map(() => [])
  constructor(readonly palette: Palette = neutral) {}
  private add(
    g: T.BufferGeometry,
    color: Paint,
    p: Point = [0, 0, 0],
    rotation: Point = [0, 0, 0],
    tint?: T.Color,
    surface?: number,
  ) {
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    const geom = g.index ? g.toNonIndexed() : g
    if (geom !== g) g.dispose()
    geom.deleteAttribute('uv')
    geom.applyMatrix4(
      new T.Matrix4().compose(
        new T.Vector3(...p),
        new T.Quaternion().setFromEuler(new T.Euler(...rotation)),
        new T.Vector3(1, 1, 1),
      ),
    )
    const pos = geom.getAttribute('position'),
      norm = geom.getAttribute('normal'),
      n = pos.count
    const uv = new Float32Array(2 * n),
      a = new Float32Array(n * 3)
    const base = tint ?? new T.Color(this.palette[color])
    const material =
      surface ??
      (color === 'lens'
        ? 2
        : color === 'trim' && this.palette.trim === 0x9b4925
          ? 3
          : color === 'dark' || color === 'trim'
            ? 0
            : 1)
    // Project in object units, per triangle rather than per smoothed normal.
    // Neighbouring vertices of a facet always use the same projection, even
    // around radiused edges. Longitudinal grain follows the stock and grip.
    const density = material === 3 ? 0.031 : material === 0 ? 0.12 : 0.057
    for (let f = 0; f < n; f += 3) {
      const nx = Math.abs(norm.getX(f) + norm.getX(f + 1) + norm.getX(f + 2))
      const ny = Math.abs(norm.getY(f) + norm.getY(f + 1) + norm.getY(f + 2))
      const nz = Math.abs(norm.getZ(f) + norm.getZ(f + 1) + norm.getZ(f + 2))
      const vertical = ny > nx && ny > nz,
        end = nz > nx && nz > ny
      for (let i = f; i < f + 3; i++) {
        const x = pos.getX(i),
          y = pos.getY(i),
          z = pos.getZ(i)
        uv[2 * i] = (end ? x : z) * density
        uv[2 * i + 1] = (vertical ? x : y) * density
        const max = Math.max(
          Math.abs(norm.getX(i)),
          Math.abs(norm.getY(i)),
          Math.abs(norm.getZ(i)),
        )
        const wear = material === 1 ? (1 - max) ** 2 * 0.14 : 0
        const light = 1 - 0.19 * Math.max(0, -norm.getY(i))
        a[3 * i] = base.r * light + wear
        a[3 * i + 1] = base.g * light + wear
        a[3 * i + 2] = base.b * light + wear
      }
    }
    geom.setAttribute('uv', new T.BufferAttribute(uv, 2))
    geom.setAttribute('color', new T.BufferAttribute(a, 3))
    this.bins[material].push(geom)
  }
  // Reuse the project's original 0.1 contours. Preserve animated child
  // transforms and the original tints, and batch only within a rigid part.
  static classic(source: T.Object3D): T.Group {
    const panel = new Sculpt(),
      parts: T.Group[] = []
    for (const obj of source.children) {
      if (!(obj instanceof T.Mesh)) {
        parts.push(Sculpt.classic(obj))
        continue
      }
      const m = obj.material as T.MeshStandardMaterial
      const surface = m.name === 'walnut' ? 3 : m.name === 'rubber' ? 0 : 1
      const tint = m.color.clone()
      if (surface === 3) tint.set(0x814429)
      if (m.name === 'oxide') tint.set(0x282e36)
      if (m.name === 'blued') tint.set(0x414953)
      obj.updateMatrix()
      let g: T.BufferGeometry = obj.geometry
      // Subpixel sight ruler bars don't need the bevel tessellation of the
      // body panels. Preserve their exact dimensions and normal direction.
      if (g instanceof RoundedBoxGeometry) {
        const { width: w, height: h, depth: d } = g.parameters
        if (Math.min(w, h, d) < 0.15) {
          g.dispose()
          g = new T.BoxGeometry(w, h, d)
        }
      }
      panel.add(
        g.applyMatrix4(obj.matrix),
        'metal',
        undefined,
        undefined,
        tint,
        surface,
      )
    }
    const root = panel.finish(source.name)
    root.position.copy(source.position)
    root.quaternion.copy(source.quaternion)
    for (const part of parts) root.add(part)
    return root
  }
  block(c: Paint, p: Point, s: Point, tilt = 0, roundness?: number) {
    const small = Math.min(...s),
      big = Math.max(...s)
    const radius = roundness ?? Math.min(small * 0.16, big * 0.028)
    // Keep tiny stripes and highly flattened graphic panels as cheap boxes.
    const round =
      roundness !== undefined
        ? roundness > 0
        : small / big > 0.075 && small > (big < 0.9 ? 0.012 : 0.65)
    const g = round
      ? new RoundedBoxGeometry(...s, small > 1.15 && big > 2.4 ? 2 : 1, radius)
      : new T.BoxGeometry(...s)
    this.add(g, c, p, [tilt, 0, 0])
  }
  // A soft chamfered visual shell. Twenty contour samples preserve large
  // planar faces while rounded normals highlight narrower painted corners.
  form(c: Paint, sections: Section[], bevelRatio = 0.18) {
    const sorted = sections
      .slice()
      .sort((a, b) => a[0] - b[0])
      .filter((a, i, r) => i === 0 || Math.abs(a[0] - r[i - 1][0]) > 1e-5)
    if (sorted.length < 2) return
    const rings: Section[] = []
    for (const [i, s] of sorted.entries()) {
      const [z, w, h, y] = s
      if (i === 0 || i === sorted.length - 1) {
        const dz = Math.min(
          Math.abs(sorted[i ? i - 1 : 1][0] - z) * 0.35,
          Math.min(w, h) * bevelRatio,
        )
        const end: [number, number, number, number] = [
          z,
          w * (1 - bevelRatio * 0.44),
          h * (1 - bevelRatio * 0.44),
          y,
        ]
        const shoulder: Section = [z + (i ? -dz : dz), w, h, y]
        if (i) rings.push(shoulder, end)
        else rings.push(end, shoulder)
      } else rings.push(s)
    }
    const pts: number[] = [],
      normals: number[] = [],
      inds: number[] = [],
      stride = 20
    for (const [i, [z, w, h, y]] of rings.entries()) {
      const r = Math.min(w, h) * bevelRatio
      const before = rings[Math.max(i - 1, 0)],
        after = rings[Math.min(i + 1, rings.length - 1)]
      const distance = Math.max(1e-6, after[0] - before[0])
      for (const [cx, cy, a] of [
        [w - r, h - r, Math.PI / 2],
        [w - r, -h + r, 0],
        [-w + r, -h + r, -Math.PI / 2],
        [-w + r, h - r, -Math.PI],
      ]) {
        for (let k = 0; k < 5; k++) {
          const theta = a - (k * Math.PI) / 8,
            px = Math.cos(theta),
            py = Math.sin(theta)
          const bx = cx + r * px,
            by = cy + r * py
          pts.push(bx, y + by, z)
          const dz =
            -(
              Math.abs(px) * (after[1] - before[1]) +
              Math.abs(py) * (after[2] - before[2]) +
              py * (after[3] - before[3])
            ) / distance
          const len = Math.hypot(px, py, dz)
          normals.push(px / len, py / len, dz / len)
        }
      }
    }
    for (let i = 1; i < rings.length; i++)
      for (let j = 0; j < stride; j++) {
        const a = stride * (i - 1) + j,
          b = stride * (i - 1) + ((j + 1) % stride)
        inds.push(a, a + stride, b, b, a + stride, b + stride)
      }
    for (const end of [0, rings.length - 1]) {
      const start = pts.length / 3,
        offset = end * stride * 3,
        sign = end ? 1 : -1
      for (let j = 0; j < stride; j++) {
        pts.push(...pts.slice(offset + j * 3, offset + j * 3 + 3))
        normals.push(0, 0, sign)
      }
      for (let j = 1; j < stride - 1; j++) {
        if (end) inds.push(start, start + j + 1, start + j)
        else inds.push(start, start + j, start + j + 1)
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    g.setIndex(inds)
    this.add(g, c)
  }
  tube(
    c: Paint,
    p: Point,
    radius: number,
    length: number,
    axis: 'z' | 'x' | 'y' = 'z',
    sides = 12,
  ) {
    const g = new T.CylinderGeometry(
      radius,
      radius,
      length,
      Math.max(12, sides),
    )
    this.add(
      g,
      c,
      p,
      axis === 'z'
        ? [Math.PI / 2, 0, 0]
        : axis === 'x'
          ? [0, 0, Math.PI / 2]
          : [0, 0, 0],
    )
  }
  // Hard-surface side silhouettes. Points are (z, y) in the shared wrist rig.
  profile(
    c: Paint,
    path: [number, number][],
    width: number,
    x = 0,
    edge = 0.08,
  ) {
    const shape = new T.Shape(path.map(([z, y]) => new T.Vector2(-z, y)))
    const g = new T.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: edge > 0,
      bevelSize: edge,
      bevelThickness: edge,
      bevelSegments: 1,
      steps: 1,
    })
    this.add(g, c, [x - width / 2, 0, 0], [0, Math.PI / 2, 0])
  }
  ring(c: Paint, p: Point, r: number, t: number) {
    this.add(new T.TorusGeometry(r, t, 6, 20), c, p)
  }
  // Turned contours for scopes, collars and the two suppressor variants.
  turned(c: Paint, y: number, rings: [number, number][]) {
    const path = rings.map(([z, r]) => new T.Vector2(r, z))
    path.unshift(new T.Vector2(0, path[0].y))
    path.push(new T.Vector2(0, path[path.length - 1].y))
    this.add(new T.LatheGeometry(path, 20), c, [0, y, 0], [Math.PI / 2, 0, 0])
  }
  blade(stations: [number, number, number][]) {
    const pts: number[] = []
    for (const s of [-1, 1]) {
      let last: Point[] = []
      for (const [z, top, bottom] of stations) {
        const w = s * Math.min(0.39, (top - bottom) * 0.27)
        const edge: Point[] = [
          [0, top, z],
          [w * 0.73, top, z],
          [w, top - (top - bottom) * 0.17, z],
          [w, top - (top - bottom) * 0.53, z],
          [w * 0.21, bottom + 0.16 * Math.abs(w), z],
          [0, bottom, z],
        ]
        if (last.length)
          for (let i = 0; i < edge.length - 1; i++) {
            const a = last[i],
              b = last[i + 1],
              d = edge[i],
              e = edge[i + 1]
            if (s > 0) pts.push(...a, ...b, ...d, ...d, ...b, ...e)
            else pts.push(...a, ...d, ...b, ...d, ...e, ...b)
          }
        last = edge
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    this.add(g, 'metal')
  }
  globe(c: Paint, p: Point, r: number) {
    this.add(new T.IcosahedronGeometry(r, 2), c, p)
  }
  append(other: Sculpt, angle: number) {
    for (const [index, list] of other.bins.entries())
      for (const g of list) this.bins[index].push(g.rotateX(angle))
    other.bins = materials.map(() => [])
  }
  finish(name: string) {
    const root = new T.Group()
    root.name = name
    for (const [i, geometries] of this.bins.entries())
      if (geometries.length) {
        const combined = mergeGeometries(geometries)!
        geometries.forEach((g) => g.dispose())
        combined.computeBoundingSphere()
        const m = new T.Mesh(combined, materials[i])
        m.name = name + '-surface-' + i
        root.add(m)
      }
    return root
  }
}

type ShapeFamily =
  | 'carbine'
  | 'guard'
  | 'compact'
  | 'bull'
  | 'rail'
  | 'optic'
  | 'scatter'
  | 'drum'
  | 'short'
  | 'heavy'
type Design = {
  family: ShapeFamily
  length: number
  tail: number
  width: number
  height: number
  shell: number
  trim: number
}
const designs: Record<string, Design> = {
  famas: {
    family: 'guard',
    length: 49,
    tail: 11,
    width: 3.24,
    height: 2.65,
    shell: 0x5b6263,
    trim: 0x454947,
  },
  m4: {
    family: 'carbine',
    length: 54,
    tail: 15,
    width: 2.73,
    height: 2.41,
    shell: 0x4f5653,
    trim: 0x41494b,
  },
  m4a1: {
    family: 'rail',
    length: 65,
    tail: 21,
    width: 2.44,
    height: 2.18,
    shell: 0x45494b,
    trim: 0x3e454a,
  },
  akr12: {
    family: 'rail',
    length: 57,
    tail: 17,
    width: 2.8,
    height: 2.65,
    shell: 0x565e5b,
    trim: 0x444c45,
  },
  galil: {
    family: 'carbine',
    length: 53,
    tail: 20,
    width: 2.62,
    height: 2.51,
    shell: 0x5e6256,
    trim: 0x696052,
  },
  awp: {
    family: 'optic',
    length: 72,
    tail: 21,
    width: 3.1,
    height: 2.7,
    shell: 0x565e49,
    trim: 0x41493e,
  },
  scout: {
    family: 'optic',
    length: 62,
    tail: 17,
    width: 2.25,
    height: 2.04,
    shell: 0x70695c,
    trim: 0x5a554a,
  },
  g3sg1: {
    family: 'optic',
    length: 64,
    tail: 20,
    width: 2.9,
    height: 2.43,
    shell: 0x585f60,
    trim: 0x474e4b,
  },
  sawedoff: {
    family: 'short',
    length: 35,
    tail: 9,
    width: 2.75,
    height: 2.27,
    shell: 0x62615c,
    trim: 0x74503a,
  },
  nova: {
    family: 'scatter',
    length: 56,
    tail: 17,
    width: 2.66,
    height: 2.3,
    shell: 0x515b60,
    trim: 0x3f4547,
  },
  xm1014: {
    family: 'scatter',
    length: 60,
    tail: 21,
    width: 2.92,
    height: 2.47,
    shell: 0x606357,
    trim: 0x4b5148,
  },
  spas: {
    family: 'heavy',
    length: 57,
    tail: 18,
    width: 3.22,
    height: 2.86,
    shell: 0x555a5d,
    trim: 0x41484a,
  },
  m249: {
    family: 'drum',
    length: 64,
    tail: 20,
    width: 3.5,
    height: 3.1,
    shell: 0x606957,
    trim: 0x4c5348,
  },
  mp5: {
    family: 'compact',
    length: 42,
    tail: 15,
    width: 2.33,
    height: 2.12,
    shell: 0x505b60,
    trim: 0x42494d,
  },
  mp7: {
    family: 'rail',
    length: 35,
    tail: 11,
    width: 2.65,
    height: 2.33,
    shell: 0x666a5e,
    trim: 0x4d554c,
  },
  p90: {
    family: 'bull',
    length: 43,
    tail: 15,
    width: 3.31,
    height: 2.84,
    shell: 0x676851,
    trim: 0x515849,
  },
  mac10: {
    family: 'compact',
    length: 31,
    tail: 8,
    width: 3.1,
    height: 2.45,
    shell: 0x545e60,
    trim: 0x444c50,
  },
  ump45: {
    family: 'compact',
    length: 45,
    tail: 18,
    width: 2.79,
    height: 2.6,
    shell: 0x576065,
    trim: 0x434a4f,
  },
}
function bow(c: Sculpt, forward = -7, bottom = -5.35) {
  c.profile(
    'dark',
    [
      [forward, -1.2],
      [forward + 0.14, bottom + 0.66],
      [forward + 0.88, bottom],
      [-1.45, bottom],
      [-0.65, -4.5],
      [-0.65, -1.3],
      [-1.06, -1.3],
      [-1.11, -4.22],
      [-1.68, bottom + 0.42],
      [forward + 1, bottom + 0.42],
      [forward + 0.55, bottom + 0.94],
      [forward + 0.41, -1.2],
    ],
    1,
    0,
    0.065,
  )
  c.profile(
    'metal',
    [
      [-3.5, -1.65],
      [-2.8, -1.85],
      [-2.67, -3.3],
      [-3.14, -4.04],
      [-3.92, -4.35],
      [-3.26, -3.55],
      [-3.13, -2.8],
    ],
    0.46,
  )
}

function stock(c: Sculpt, id: string, d: Design) {
  const end = d.tail + 6,
    fixed = [
      'nova',
      'sawedoff',
      'awp',
      'scout',
      'xm1014',
      'm249',
      'p90',
      'famas',
    ].includes(id)
  if (fixed) {
    const short = id === 'sawedoff',
      wide = id === 'p90' || id === 'famas'
    const high = wide ? 2.45 : 1.75,
      low = short ? -5.75 : wide ? -5.4 : -7
    const half = wide ? 2.65 : 2.08
    c.form(
      'trim',
      [
        [2, 1.61, 1.32, -0.32],
        [6, half * 0.74, 1.52, -0.47],
        [9, half * 0.83, (high + 2.42) / 2, (high - 2.42) / 2],
        [end - 3, half, (high - low) / 2, (high + low) / 2],
        [end, half * 0.94, (high - low) / 2, (high + low) / 2],
      ],
      wide ? 0.4 : 0.59,
    )
    c.profile(
      'dark',
      [
        [end - 1, high + 0.25],
        [end + 0.05, high + 0.1],
        [end + 0.61, low],
        [end - 0.27, low - 0.36],
      ],
      wide ? 5.4 : 4,
      0,
      0.18,
    )
    if (d.family === 'optic' || id === 'm249')
      c.form(
        'shell',
        [
          [7, 1.94, 0.85, 1.6],
          [10, 2.1, 1.36, 2],
          [end - 3, 2.1, 1.36, 2],
        ],
        0.35,
      )
    return
  }
  const wire =
    d.family === 'compact' || id === 'mp7' || id === 'spas' || id === 'galil'
  if (wire) {
    c.profile(
      'shell',
      [
        [2, 1.32],
        [end, 0.92],
        [end, -0.3],
        [4, -0.54],
      ],
      2.56,
    )
    c.profile(
      'shell',
      [
        [4, -1.77],
        [4, -0.73],
        [end - 1, -4.83],
        [end, -6.14],
      ],
      1.95,
    )
  } else {
    c.tube('dark', [0, 0.17, (end + 3) * 0.5], 1.38, end - 3)
    c.tube('metal', [0, 0.17, 5.25], 1.63, 0.69)
    c.form(
      'trim',
      [
        [7, 1.47, 1.38, 0.13],
        [9, 1.84, 1.62, 0.17],
        [end - 1, 1.95, 1.75, 0.26],
      ],
      0.78,
    )
    c.profile(
      'trim',
      [
        [8, 0.3],
        [end - 0.5, 0.2],
        [end, -6.45],
        [end - 1.6, -6.34],
        [12, -2.52],
        [8, -1.43],
      ],
      2.76,
      0,
      0.22,
    )
    for (const s of [-1, 1]) {
      c.profile(
        'dark',
        [
          [13, -1],
          [end - 2, -1],
          [end - 2, -4.54],
        ],
        0.1,
        s * 1.58,
      )
      c.block(
        'shell',
        [s * 1.69, 0.73, (8 + end) * 0.5],
        [0.45, 1.4, end - 8],
        0,
        0.16,
      )
      c.tube('metal', [s * 2, -0.91, 10], 0.31, 0.33, 'x')
    }
    c.profile(
      'dark',
      [
        [8.2, -1.39],
        [12, -2.22],
        [13, -3.55],
        [8.6, -2.49],
      ],
      1.6,
    )
  }
  c.profile(
    'dark',
    [
      [end - 1.15, 1.48],
      [end + 0.41, 1.55],
      [end + 0.8, -6.55],
      [end - 0.73, -6.47],
    ],
    3.27,
    0,
    0.18,
  )
  for (let i = 0; i < 9; i++)
    c.block(
      'shell',
      [0, 0.87 - i * 0.8, end + 0.48 + i * 0.043],
      [3.1, 0.35, 0.34],
      0,
      0,
    )
}

function scope(c: Sculpt, small: boolean) {
  const y = small ? 5.65 : 6.52,
    r = small ? 2.08 : 2.73
  c.turned('dark', y, [
    [-26, r],
    [-25.6, r + 0.12],
    [-22, r + 0.12],
    [-17, 1.43],
    [-4, 1.43],
    [-2, r - 0.38],
    [3, r - 0.38],
    [3.4, r - 0.56],
  ])
  for (const z of [-15, -6]) {
    c.profile(
      'shell',
      [
        [z - 1.5, 2.2],
        [z + 1.5, 2.2],
        [z + 0.88, y],
        [z - 0.88, y],
      ],
      2.8,
    )
    c.tube('shell', [0, y, z], 1.88, 1.7)
    for (const s of [-1, 1]) c.tube('metal', [s * 1.6, y, z], 0.41, 0.84, 'x')
  }
  for (const z of [-25, -23.9, -1.35, 1.4, 2.94])
    c.tube(
      z === 1.4 ? 'metal' : 'shell',
      [0, y, z],
      z < -20 ? r + 0.18 : r - 0.28,
      0.34,
      'z',
      24,
    )
  for (const a of ['x', 'y'] as const) {
    c.tube('shell', [0, y, -10.7], 1.5, 5.5, a)
    c.tube(
      'dark',
      [a === 'x' ? -2.8 : 0, y + (a === 'y' ? 2.8 : 0), -10.7],
      1.58,
      0.44,
      a,
    )
  }
  c.turned('lens', y, [
    [3.39, r - 0.77],
    [3.49, r - 0.79],
    [3.53, (r - 0.79) * 0.71],
    [3.56, (r - 0.79) * 0.4],
    [3.58, 0.05],
  ])
  for (let i = 0; i < 24; i++) {
    const a = (2 * Math.PI * i) / 24
    c.tube(
      'shell',
      [Math.sin(a) * (r - 0.39), y + Math.cos(a) * (r - 0.39), 2.17],
      0.107,
      1.03,
      'z',
      12,
    )
  }
  c.ring('dark', [0, y, 3.53], r - 0.6, 0.19)
  c.ring('metal', [0, y, 3.55], r - 0.81, 0.038)
  c.block('metal', [0, y + 1.36, 3.51], [0.048, 0.42, 0.04], 0, 0)
}

function sights(c: Sculpt, id: string, front: number, h: number) {
  const classic = id === 'akr12',
    carry = id === 'famas' || id === 'p90' || id === 'm4'
  const y = classic ? 5.1 : carry ? h + 3.85 : h + 2.18
  if (carry) {
    c.profile(
      'dark',
      [
        [-20, h - 0.6],
        [-15, y - 0.2],
        [-1, y - 0.2],
        [3, h - 0.6],
        [0.81, h - 0.6],
        [-2, y - 1.31],
        [-14.5, y - 1.31],
        [-18, h - 0.6],
      ],
      2.05,
    )
    c.tube('shell', [0, y - 0.9, -1.7], 0.89, 3.02, 'x')
  }
  if (classic) {
    c.profile(
      'dark',
      [
        [-23, 1.6],
        [-22, 4.14],
        [-16, 4.05],
        [-15.6, 2.6],
        [-16.2, 1.5],
      ],
      3.45,
    )
    c.block('metal', [0, 4.17, -18.48], [2.43, 0.34, 7], -0.047, 0)
    for (let i = 0; i < 6; i++)
      c.block(
        'dark',
        [0, 4.35 + 0.049 * i, -20.3 + i * 0.72],
        [i % 2 ? 0.78 : 1.35, 0.067, 0.16],
        0,
        0,
      )
    c.block('dark', [0, 4.35, -18.65], [3.04, 0.61, 0.93], 0, 0.1)
    for (const s of [-1, 1])
      c.block('dark', [s * 0.82, 4.67, -15.31], [1.06, 0.82, 0.62], 0, 0.1)
  } else {
    c.profile(
      'dark',
      [
        [-4, h - 0.41],
        [0.36, h - 0.41],
        [0.19, y - 0.68],
        [-2.8, y - 0.68],
      ],
      2.53,
    )
    c.ring('dark', [0, y, -0.6], 0.79, 0.265)
    c.tube('metal', [0, y - 1, -1.23], 0.61, 3.45, 'x')
    for (const s of [-1, 1])
      c.block(
        'shell',
        [s * 1.33, y - 0.24, -1.13],
        [0.4, 2.23, 1.65],
        -0.31,
        0.13,
      )
  }
  c.tube('shell', [0, 0.62, front], 1.18, 2.22)
  c.profile(
    'dark',
    [
      [front - 1, 1],
      [front - 0.42, y - 0.72],
      [front + 0.65, y - 0.72],
      [front + 2.8, 1],
      [front + 1.6, 1],
      [front + 0.38, y - 1.51],
      [front, 1],
    ],
    1.25,
  )
  c.ring('shell', [0, y, front], 1.09, 0.22)
  c.block('dark', [0, y - 0.62, front], [0.28, 1.45, 0.42], 0, 0)
  c.block('metal', [0, y + 0.04, front], [0.32, 0.19, 0.49], 0, 0)
}

function magazine(c: Sculpt, id: string, d: Design) {
  const drum = d.family === 'drum',
    smg = d.family === 'compact' || id === 'mp7'
  const curved = id === 'akr12' || id === 'galil'
  const depth = smg ? 2.13 : drum ? 5 : 3.23,
    w = drum ? 4 : smg ? 1.38 : 1.67
  const length = curved
    ? 14.1
    : d.family === 'optic'
      ? 6.81
      : smg
        ? 12.4
        : 10.83
  const sweep = curved
    ? 5.5
    : id === 'mp5'
      ? 3.04
      : drum
        ? 0.02
        : smg
          ? -0.85
          : 1.34
  const path = (t: number) => sweep * (curved || id === 'mp5' ? t * t : t)
  const sections: Section[] = [-0.12, 0.2, 0.4, 0.6, 0.81, 1].map((t) => [
    length * t,
    w,
    depth,
    path(t),
  ])
  c.form(drum ? 'trim' : 'dark', sections, 0.155)
  for (const sign of [-1, 1]) {
    for (let j = -1; j <= 1; j++) {
      const points: [number, number][] = []
      for (const i of [1, 2, 3, 4, 5, 6]) {
        const t = i * 0.143
        points.push([t * length, path(t) + j * depth * 0.52])
      }
      const back = points
        .slice()
        .reverse()
        .map(([z, y]): [number, number] => [z, y + 0.32])
      c.profile('shell', [...points, ...back], 0.115, sign * w, 0.051)
    }
  }
  for (const t of [0.09, 0.94, 1])
    c.block(
      t === 1 ? 'shell' : 'dark',
      [0, path(t), length * t],
      [2 * w + 0.28, depth * 2 + 0.21, t === 1 ? 0.49 : 0.27],
      0,
      0.06,
    )
  const mag = c.finish('magazine-surface')
  const parent = new T.Group()
  parent.name = 'mag'
  parent.position.set(0, -2.43, id === 'mac10' ? 1 : -10.69)
  mag.rotateX(Math.PI / 2)
  parent.add(mag)
  return { mag: parent, contact: [0, -length * 0.58, path(0.58)] as Point }
}
function longProp(id: string, d: Design): HeldArtProp {
  const { family, length, width, height: h } = d
  const w = width * 0.77,
    nose = -length,
    ak = id === 'akr12',
    optic = family === 'optic'
  const pump = family === 'scatter' || family === 'heavy' || family === 'short'
  const bull = id === 'p90',
    wood = id === 'sawedoff',
    silent = id === 'm4a1'
  const p: Palette = {
    shell: ak ? 0x343b46 : d.shell,
    dark: 0x1b2026,
    metal: 0x838991,
    trim: wood ? 0x9b4925 : optic ? d.shell : d.trim,
    lens: 0x0b2538,
  }
  const c = new Sculpt(p),
    bolt = new Sculpt(p)
  const front = ak
    ? -39
    : silent
      ? -43
      : optic
        ? nose + (id === 'scout' ? 24 : 21)
        : pump
          ? Math.max(nose + 9, -39)
          : Math.max(-46, nose + (family === 'compact' || bull ? 5 : 10))
  const reach = Math.max(-27.6, front + 4.2)
  stock(c, id, d)
  // Each receiver is built in layers around a contoured upper, with a
  // separate lower that follows the grip and magazine well.
  const small = family === 'compact' || id === 'mp7'
  const sport = id === 'awp' || id === 'scout'
  const lip = optic ? -3.15 : small ? -3.78 : -4.24
  if (pump || sport) {
    c.form(
      sport ? 'trim' : 'shell',
      [
        [-18.4, w * 0.91, 1.12, -0.87],
        [-16, w, 1.61, -0.77],
        [-7, w * 1.04, 1.83, -0.69],
        [-2, w, 1.56, -0.52],
        [2, w * 0.93, 1.34, -0.39],
        [5, w * 0.81, 1.07, -0.04],
      ],
      0.56,
    )
  } else {
    c.profile(
      'shell',
      [
        [4, 0.81],
        [-18, 0.81],
        [-18, -1.34],
        [-14, -1.85],
        [-13.7, lip + 0.45],
        [-7.55, lip],
        [-6.71, -2.14],
        [-2.72, -1.95],
        [1.84, -2.46],
        [3.68, -1.39],
      ],
      2 * w,
      0,
      0.19,
    )
    if (!bull && id !== 'mac10')
      c.block(
        'dark',
        [0, lip + 0.27, -10.65],
        [w * 2 + 0.58, 0.42, 6.54],
        0.06,
        0.105,
      )
  }
  if (ak || id === 'galil' || id === 'mp5' || family === 'scatter' || optic) {
    c.turned('shell', h - 1.42, [
      [-19, w * 0.65],
      [-16.8, w * 0.89],
      [1.4, w * 0.89],
      [3.83, w * 0.77],
      [4.5, w * 0.56],
    ])
    for (const z of [-16, -4, 1.45])
      c.tube('dark', [0, h - 1.42, z], w * 0.92, 0.28, 'z', 24)
  } else {
    c.form(
      'shell',
      [
        [-18, w * 0.89, h * 0.48, h * 0.49],
        [-16, w * 0.99, h * 0.57, h * 0.51],
        [-5, w * 1.02, h * 0.55, h * 0.52],
        [-2, w * 1.03, h * 0.59, h * 0.57],
        [2.45, w * 0.88, h * 0.55, h * 0.55],
        [4.53, w * 0.76, h * 0.42, h * 0.51],
      ],
      0.49,
    )
  }
  // Loft the backstrap around the glove, with the palm swell at the heel.
  const grip = new Sculpt(p)
  grip.form(
    'dark',
    [
      [0.94, 1.47, 2.38, 0.22],
      [2.72, 1.68, 2.42, 0.12],
      [4.47, 1.56, 2.29, 0.43],
      [7.83, 1.74, 2.39, 1.58],
      [11.3, 1.91, 2.65, 2.72],
      [12.15, 1.75, 2.41, 2.92],
    ],
    0.61,
  )
  grip.form(
    'trim',
    [
      [3.47, 1.61, 1.47, 0.31],
      [6.79, 1.81, 1.64, 1.25],
      [10.61, 1.98, 1.73, 2.29],
    ],
    0.59,
  )
  grip.form(
    'dark',
    [
      [11.55, 1.93, 2.56, 2.79],
      [12.28, 1.88, 2.53, 2.91],
    ],
    0.43,
  )
  c.append(grip, Math.PI / 2)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++)
      c.block(
        'dark',
        [s * (1.71 + i * 0.037), -5.7 - i * 0.59, 1 + i * 0.16],
        [0.09, 0.135, 1.75],
        -0.09,
        0,
      )
    for (const z of [-15.6, -13, -6.12, -0.2, 2.52]) {
      c.tube('dark', [s * (w + 0.12), -0.82, z], 0.41, 0.2, 'x')
      c.tube('metal', [s * (w + 0.24), -0.82, z], 0.242, 0.081, 'x')
      c.block(
        'dark',
        [s * (w + 0.285), -0.82, z],
        [0.025, 0.09, 0.38],
        -0.78,
        0,
      )
    }
    c.profile(
      'dark',
      [
        [-12.68, -1],
        [-11.3, -1.61],
        [-8.55, -1.61],
        [-8.37, -0.76],
        [-12.3, -0.56],
      ],
      0.13,
      s * (w + 0.12),
    )
    c.block('metal', [s * (w + 0.23), -0.2, -9.88], [0.032, 0.087, 2.8], 0, 0)
    c.block(
      'shell',
      [s * (w + 0.37), -0.54, -1.06],
      [0.42, 0.51, 2.66],
      0.31,
      0.1,
    )
    c.tube('dark', [s * (w + 0.41), -0.86, -0.11], 0.45, 0.52, 'x')
  }
  bow(c)
  c.tube(
    'dark',
    [0, 0.62, (nose - 14) / 2],
    pump ? 1.06 : 0.84,
    length - 14,
    'z',
    20,
  )
  if (ak) {
    // Blue steel dust cover, raised stamped ribs, tangent sight and hardwood.
    c.form(
      'shell',
      [
        [-17, 1.98, 1.63, 1.98],
        [-15, 2.04, 1.72, 1.97],
        [1.5, 2, 1.69, 1.93],
        [3.5, 1.95, 1.38, 1.66],
        [4.32, 1.68, 1.03, 1.66],
      ],
      0.69,
    )
    for (const z of [-14.8, -9.2, -3.6, 1.5])
      c.form(
        'shell',
        [
          [z - 0.23, 2.04, 1.7, 2],
          [z, 2.12, 1.81, 2],
          [z + 0.23, 2.04, 1.7, 2],
        ],
        0.68,
      )
    c.block('dark', [0, 2.05, 4.23], [1.61, 1.16, 0.71], 0, 0.15)
    c.block('metal', [0, 2.42, 4.62], [1.31, 0.18, 0.12], 0, 0)
    c.tube('dark', [0, 2.16, -31.58], 1.16, 19.65)
    c.profile(
      'shell',
      [
        [-44, 0.73],
        [-41.06, 3.41],
        [-38, 3.42],
        [-38.8, 0.89],
      ],
      2.42,
    )
    c.form(
      'trim',
      [
        [-39, 1.97, 1.24, -0.56],
        [-37.4, 2.33, 1.71, -0.68],
        [-34, 2.45, 1.78, -0.67],
        [-25, 2.44, 1.91, -0.6],
        [-22.4, 2.27, 1.65, -0.48],
        [-21.2, 2.11, 1.32, -0.4],
      ],
      0.39,
    )
    c.form(
      'trim',
      [
        [-37.7, 1.45, 0.91, 2.01],
        [-36.5, 1.84, 1.18, 2.09],
        [-24, 1.89, 1.19, 2.1],
        [-23, 1.67, 0.96, 2.05],
      ],
      0.59,
    )
    for (const z of [-38.66, -22.09])
      c.form(
        'dark',
        [
          [z - 0.52, 2.22, 2.66, 0.47],
          [z + 0.52, 2.22, 2.66, 0.47],
        ],
        0.39,
      )
    for (const s of [-1, 1]) {
      c.profile(
        'dark',
        [
          [-36, 0.83],
          [-34, 1.38],
          [-25, 1.31],
          [-24, 0.74],
        ],
        0.19,
        1.93 * s,
        0.12,
      )
      for (let j = 0; j < 3; j++)
        c.block(
          'dark',
          [s * 2.15, 1.18, -33.5 + j * 3.65],
          [0.21, 0.82, 2.51],
          0,
          0.1,
        )
      c.block('dark', [s * 2.13, 0.53, -6.2], [0.16, 0.74, 12.41], 0, 0.08)
      c.block('metal', [s * 2.24, 0.11, -7], [0.08, 0.088, 12.62], 0, 0)
    }
    c.tube('shell', [0, -0.8, -48], 0.186, 17)
  } else {
    const slim = optic || pump,
      foreY = slim ? -1.21 : 0.28
    const foreH = slim ? 1.48 : h * 0.92
    c.form(
      'trim',
      [
        [front, w * 0.89, foreH * 0.8, foreY],
        [front + 1.6, w, foreH, foreY],
        [-18, w * 1.04, foreH, foreY],
        [-15, w * 0.94, foreH * 0.93, foreY],
      ],
      pump ? 0.5 : 0.23,
    )
    if (pump) {
      c.tube('shell', [0, -1.3, (nose - 12) / 2], 0.94, length - 19)
      c.block(
        'dark',
        [0, 1.67, (nose - 15) / 2],
        [0.84, 0.28, length - 15],
        0,
        0,
      )
      for (let i = 0; i < 10; i++)
        c.block(
          'dark',
          [0, -1.37, front + 2.2 + i * 1.35],
          [w * 2 + 0.32, 2.61, 0.51],
          0,
          0.24,
        )
      if (id === 'spas')
        c.form(
          'shell',
          [
            [front - 6, 1.87, 1.61, 0.87],
            [-16, 2.36, 1.71, 0.86],
          ],
          0.44,
        )
    }
    if (bull) {
      c.profile(
        'trim',
        [
          [10, -2.01],
          [10, -5.64],
          [-12, -5.76],
          [-16, -8.71],
          [-21, -8.81],
          [-25, -2.16],
          [-20, -1.87],
          [-19.1, -5.32],
          [-16, -4.38],
          [-15, -2],
        ],
        3.24,
        0,
        0.42,
      )
      c.form(
        'shell',
        [
          [-34, 2.04, 0.77, h],
          [-5, 2.53, 0.94, h],
        ],
        0.52,
      )
    }
    if (!pump && !bull && id !== 'mp5') {
      const limit = optic || id === 'famas' ? -18 : front + 0.72
      c.block(
        'dark',
        [0, h + 0.25, (limit + 2) / 2],
        [2.3, 0.51, 2 - limit],
        0,
        0,
      )
      for (let z = limit + 0.47; z < 2; z += 1.36)
        c.block('shell', [0, h + 0.61, z], [2.88, 0.42, 0.81], 0, 0)
    }
    for (const s of [-1, 1]) {
      if (!pump || id === 'spas')
        for (let z = front + 3.1; z < -18; z += 3.14) {
          const y = slim ? foreY : 0.92
          c.profile(
            'dark',
            [
              [z - 1, y],
              [z - 0.79, y + 0.39],
              [z + 1, y + 0.39],
              [z + 1.13, y],
              [z + 0.9, y - 0.36],
              [z - 1, y - 0.36],
            ],
            0.105,
            s * (w + 0.05),
            0.068,
          )
          c.block(
            'metal',
            [s * (w + 0.16), y - 0.37, z],
            [0.05, 0.068, 1.88],
            0,
            0,
          )
          if (!slim)
            c.block(
              'dark',
              [s * (w + 0.08), -0.64, z],
              [0.26, 0.62, 1.83],
              -0.13,
              0.09,
            )
        }
      c.block(
        'dark',
        [s * (w + 0.19), 1.01, -8.86],
        [0.27, 1.59, 9.37],
        0,
        0.124,
      )
      c.block('metal', [s * (w + 0.34), 0.16, -8.89], [0.17, 0.16, 9.42], 0, 0)
    }
  }
  for (const s of [-1, 1]) {
    const x = s * (w + (ak ? 0.31 : 0.38))
    bolt.block(
      'metal',
      [x, ak ? 0.69 : 1.04, -10.9],
      [0.16, ak ? 0.38 : 0.93, 4.91],
      0,
      0.04,
    )
    bolt.block(
      'dark',
      [x + s * 0.15, ak ? 0.69 : 1.04, -10.3],
      [0.33, 0.37, 2.22],
      0,
      0,
    )
  }
  bolt.tube('dark', [-w - 1.11, 1, -11], 0.39, 1.78, 'x')
  bolt.tube('shell', [-w - 1.99, 1, -11], 0.63, 0.65, 'x')
  // Wraparound plates, fluted cooling jacket and repeated ridges are
  // silhouette details rather than paint marks on a box.
  if (id === 'm4' || id === 'm4a1') {
    for (const z of [front + 1, -18.68, -17.38])
      c.tube('dark', [0, 0.36, z], w * 1.27, 0.85, 'z', 24)
    for (const s of [-1, 1]) {
      c.profile(
        'shell',
        [
          [-7.22, 0.19],
          [-6.61, 1.98],
          [-4.86, 2.18],
          [-3.72, 0.38],
        ],
        0.29,
        s * (w + 0.45),
        0.09,
      )
      c.profile(
        'shell',
        [
          [-0.4, 0.15],
          [1.35, 1.95],
          [3.43, 1.71],
          [2.56, 0.31],
        ],
        0.54,
        s * w,
        0.12,
      )
      c.block(
        'dark',
        [s * (w * 0.98), h - 0.29, 2.67],
        [1.79, 0.65, 1.03],
        -0.05,
        0.14,
      )
      for (let j = 0; j < 5; j++)
        c.block(
          'shell',
          [s * (w + 0.81), h - 0.39 + 0.089 * j, 2.66],
          [0.12, 0.038, 0.9],
          0,
          0,
        )
    }
  } else if (id === 'mp5') {
    c.tube('shell', [0, 2.25, -23.8], 0.74, 17.33)
    c.tube('dark', [-1.42, 2.23, -26.44], 0.49, 2.63, 'x')
    c.tube('shell', [0, 1.26, -1.15], 2.08, 0.94)
  } else if (id === 'mp7' || id === 'ump45') {
    c.profile(
      'dark',
      [
        [-24, -1.38],
        [-19.8, -1.35],
        [-19.37, -8.66],
        [-22.4, -9.6],
      ],
      2.72,
      0,
      0.44,
    )
    for (let i = 0; i < 5; i++)
      c.block('trim', [0, -4 - i * 0.96, -21.46], [3.58, 0.59, 3.54], 0, 0.22)
  } else if (id === 'm249') {
    c.form(
      'trim',
      [
        [-23, 2.45, 1.04, 2.79],
        [-19, 3.07, 1.23, 3.05],
        [-5, 3.05, 1.11, 3.06],
        [-1, 2.55, 0.97, 2.67],
      ],
      0.35,
    )
    for (const s of [-1, 1]) c.tube('dark', [s * 1.89, -2.27, -39], 0.53, 22)
    for (let j = 0; j < 8; j++)
      c.block('dark', [0, 4.19, -17 + j * 1.22], [5, 0.32, 0.56], 0, 0)
  } else if (sport) {
    bolt.tube('shell', [-2.8, 1.51, -1], 0.46, 4, 'x')
    bolt.globe('dark', [-4.99, 1.46, -1], 0.87)
    for (const s of [-1, 1])
      c.tube('dark', [s * 1.38, -2.46, front + 7], 0.46, 15)
  } else if (id === 'famas') {
    c.form(
      'trim',
      [
        [4, 2.61, 1.87, 0.79],
        [8, 2.79, 2.63, 0.65],
        [15.48, 2.73, 2.65, 0.42],
      ],
      0.36,
    )
    for (let i = 0; i < 7; i++)
      c.block('dark', [0, 2.94, 5.63 + 1.31 * i], [4.5, 0.39, 0.62], 0, 0)
  }
  if (optic) scope(c, id === 'scout')
  else if (!pump || id === 'spas')
    sights(c, id, ak ? -53 : pump ? nose + 4 : front - 1, h)
  else c.tube('metal', [0, 1.9, nose + 1], 0.21, 0.71, 'y')
  if (silent) {
    c.turned('dark', 0.62, [
      [nose, 1.39],
      [nose + 0.38, 1.71],
      [-50, 1.71],
      [-48, 1.6],
      [-47, 1.22],
    ])
    for (const z of [-63, -52, -49])
      c.tube('shell', [0, 0.62, z], 1.75, 0.39, 'z', 20)
  } else if (!pump) {
    c.turned('shell', 0.62, [
      [nose, 1.03],
      [nose + 0.23, 1.22],
      [nose + 3.92, 1.22],
      [nose + 4.26, 0.9],
    ])
    c.tube('dark', [0, 0.62, nose - 0.025], 0.75, 0.08)
    for (let i = 0; i < 3; i++)
      c.block(
        'dark',
        [0, 0.62, nose + 0.77 + i * 0.95],
        [2.49, 0.74, 0.43],
        0,
        0,
      )
  }
  const body = c.finish(id)
  body.add(bolt.finish('bolt'))
  let magContact: Point | undefined
  if (!pump && !bull) {
    const m = magazine(new Sculpt(p), id, d)
    body.add(m.mag)
    magContact = m.contact
  }
  return {
    body,
    muzzle: [0, 0.62, nose],
    support: [0, -0.55, reach],
    primary: [0, -6.8, 1.3],
    magContact,
  }
}
// Individually art-directed prop silhouettes.  All values below are arbitrary
// screen-rig coordinates; the intentionally sealed shapes are decorative game art.
type SideArt = {
  shell: number
  metal: number
  trim: number
  palm: number
  nose: number
}
const pistols: Record<string, SideArt> = {
  deagle: {
    shell: 0x454c50,
    metal: 0x6a7074,
    trim: 0x292f32,
    palm: 1.05,
    nose: -24,
  },
  p250: {
    shell: 0x313b44,
    metal: 0x576873,
    trim: 0x202c32,
    palm: 0.96,
    nose: -15.7,
  },
  dualies: {
    shell: 0x252c30,
    metal: 0x505c60,
    trim: 0x655240,
    palm: 0.94,
    nose: -18.6,
  },
  revolver: {
    shell: 0x363c3d,
    metal: 0x6a7475,
    trim: 0x604e3c,
    palm: 1.02,
    nose: -22.4,
  },
}

// A continuous ergonomic sweep, modeled as art surfaces in the palm's frame.
// This is a closed contoured shape (not a working grip or any internal detail).
function sidePalm(p: Palette, width: number, warm: boolean) {
  const c = new Sculpt(p)
  const w = width
  c.form(
    'dark',
    [
      [1.3, 1.5 * w, 1.7, 0.35],
      [3.1, 1.64 * w, 2.05, 0.48],
      [5.4, 1.73 * w, 2.4, 0.77],
      [8.6, 1.76 * w, 2.3, 1.4],
      [10.8, 1.64 * w, 2.05, 1.94],
      [11.8, 1.47 * w, 1.78, 2.12],
    ],
    0.37,
  )
  c.form(
    warm ? 'trim' : 'shell',
    [
      [3.9, 1.64 * w, 1.62, 0.45],
      [5.6, 1.8 * w, 1.96, 0.81],
      [8.25, 1.82 * w, 1.91, 1.33],
      [10, 1.67 * w, 1.44, 1.8],
    ],
    0.43,
  )
  c.form(
    'dark',
    [
      [10.9, 1.67 * w, 1.96, 1.97],
      [11.8, 1.71 * w, 1.97, 2.14],
      [12.1, 1.51 * w, 1.76, 2.16],
    ],
    0.34,
  )
  // Subtle small textured insets, chosen for readability at phone scale.
  for (const sign of [-1, 1])
    for (let i = 0; i < (warm ? 4 : 5); i++) {
      c.block(
        'dark',
        [sign * 1.77 * w, 0.76 + i * 0.18, 5.2 + i * 0.78],
        [0.08, 1.25, 0.19],
        0.12,
        0,
      )
    }
  return c
}

function handgun(id: string): HeldArtProp {
  const d = pistols[id],
    z = d.nose,
    wheel = id === 'revolver',
    heavy = id === 'deagle'
  const palette: Palette = {
    shell: d.shell,
    metal: heavy ? 0xa9afb6 : wheel ? 0x78838a : 0x656e77,
    trim: d.trim,
    dark: 0x181d22,
    lens: 0xb4e698,
  }
  const frame = new Sculpt(palette),
    slide = new Sculpt(palette)
  const drum = wheel ? new Sculpt(palette) : null
  const w = heavy ? 2.03 : id === 'p250' ? 1.52 : 1.55
  const stop = wheel ? -8.3 : z + (id === 'dualies' ? 5 : 1.3)
  const rear = heavy ? 3.77 : id === 'p250' ? 2.97 : 3.34
  frame.profile(
    'dark',
    [
      [stop, 0.11],
      [2.67, 0.11],
      [rear + 0.6, -0.94],
      [2.06, -2.16],
      [-6.57, -1.91],
      [stop + 1.6, -1.65],
      [stop, -1.07],
    ],
    2 * w - 0.23,
    0,
    0.115,
  )
  bow(frame, -7.75, -5.24)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3 && !wheel; i++)
      frame.block(
        'shell',
        [s * (w - 0.24), -1.42, stop + 1.65 + i * 0.97],
        [0.55, 0.47, 0.71],
        0,
        0,
      )
    frame.tube('metal', [s * w, -1.12, -1], 0.32, 0.19, 'x')
    frame.block('shell', [s * w, -0.88, -3.14], [0.4, 0.51, 2.32], 0, 0.09)
  }
  // Rear knurl, rails, blade sight and recessed breech move as one assembly.
  if (drum) {
    slide.turned('metal', 1, [
      [z, 1.12],
      [z + 0.3, 1.28],
      [-9.8, 1.32],
      [-9, 1.65],
    ])
    slide.profile(
      'shell',
      [
        [z + 0.32, 1.35],
        [-9, 1.35],
        [-9, -1.12],
        [-17, -1.12],
        [z + 0.32, -0.27],
      ],
      1.73,
    )
    drum.turned('metal', 0, [
      [-8.97, 2.09],
      [-8.54, 2.53],
      [-2.96, 2.53],
      [-2.56, 2.12],
    ])
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      drum.tube(
        'shell',
        [Math.sin(a) * 2.22, Math.cos(a) * 2.22, -6.37],
        0.396,
        3.98,
      )
    }
    slide.profile(
      'shell',
      [
        [-3, -0.24],
        [3, -0.24],
        [1.08, 2.88],
        [-3.4, 2.88],
      ],
      3.32,
    )
  } else {
    slide.form(
      heavy ? 'metal' : 'shell',
      [
        [z, w * 0.86, 1.12, 1.25],
        [z + 0.64, w, 1.34, 1.26],
        [-6.1, w, 1.34, 1.26],
        [rear - 0.65, w, 1.37, 1.24],
        [rear, w * 0.89, 1.25, 1.17],
      ],
      0.21,
    )
    if (heavy) {
      slide.profile(
        'shell',
        [
          [z, 1.51],
          [-7, 1.51],
          [-8, 2.95],
          [z + 1, 2.95],
        ],
        2.42,
      )
      for (let j = 0; j < 7; j++)
        slide.block('metal', [0, 3, -19 + j * 1.41], [2.36, 0.18, 0.84], 0, 0)
    }
    if (id === 'dualies') slide.tube('metal', [0, 2.24, z * 0.65], 0.65, 10.6)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const pos = rear - 1 - i * 0.52
        slide.block(
          'dark',
          [s * (w + 0.025), 1.22, pos],
          [0.111, 2.06, 0.214],
          heavy ? 0.33 : -0.19,
          0,
        )
        slide.block(
          'metal',
          [s * (w + 0.084), 1.23, pos - 0.096],
          [0.046, 2.05, 0.061],
          heavy ? 0.33 : -0.19,
          0,
        )
      }
      slide.block(
        'dark',
        [s * w, 0.33, z * 0.64],
        [0.072, 0.22, -z * 0.62],
        0,
        0,
      )
      slide.block(
        'metal',
        [s * w, 0.16, z * 0.64],
        [0.082, 0.071, -z * 0.61],
        0,
        0,
      )
      slide.profile(
        'dark',
        [
          [z + 2, 1.77],
          [z + 2.42, 0.84],
          [z + 6.6, 0.84],
          [z + 6.8, 1.77],
        ],
        0.058,
        s * w,
        0.036,
      )
      for (let i = 0; i < 5; i++)
        slide.block(
          'metal',
          [s * (w + 0.07), 1.29, z + 2.62 + 0.54 * i],
          [0.04, 0.46, 0.17],
          -0.22,
          0,
        )
    }
    slide.block('dark', [0.39, 2.56, -6.4], [2.19, 0.25, 4.52], 0, 0.104)
    slide.block('metal', [0.42, 2.66, -6.5], [1.99, 0.16, 3.94], 0, 0.058)
    slide.block('dark', [0, 1.33, rear], [1.86, 1.96, 0.21], 0, 0.064)
    for (let j = 0; j < 6; j++)
      slide.block(
        'shell',
        [0, 0.69 + j * 0.234, rear + 0.136],
        [1.47, 0.112, 0.12],
        0,
        0,
      )
  }
  const frontY = heavy ? 3.4 : wheel ? 2.62 : 2.88
  slide.block('dark', [0, frontY, z + 1.31], [0.59, 0.88, 1.39], -0.13, 0.071)
  slide.tube('lens', [0, frontY + 0.11, z + 2.07], 0.177, 0.075)
  slide.block('dark', [0, 2.59, rear - 1.27], [2.79, 0.54, 1.94], 0, 0.11)
  for (const s of [-1, 1]) {
    slide.profile(
      'dark',
      [
        [rear - 2, 2.46],
        [rear - 1.47, 3.43],
        [rear - 0.26, 3.43],
        [rear - 0.15, 2.45],
      ],
      0.88,
      s * 0.91,
    )
    slide.tube('lens', [s * 0.92, 3.12, rear - 0.13], 0.175, 0.12)
  }
  if (id !== 'p250')
    frame.profile(
      'shell',
      [
        [rear - 0.73, -0.71],
        [rear + 0.52, -0.72],
        [rear + 0.94, 1.53],
        [rear + 0.51, 1.81],
        [rear, 1.29],
      ],
      0.8,
    )
  frame.append(
    sidePalm(palette, d.palm, wheel || id === 'dualies'),
    Math.PI / 2,
  )
  const body = frame.finish(id)
  body.add(slide.finish(wheel ? 'barrel' : 'bolt'))
  if (drum) {
    const cylinder = drum.finish('cylinder')
    cylinder.position.y = .49
    body.add(cylinder)
  }
  const primary: Point = [0, -7, 1],
    muzzle: Point = [0, 1.05, z]
  let magContact: Point | undefined
  if (id !== 'revolver') {
    // The magazine detaches independently of the slide.
    const a = new Sculpt(palette)
    a.form(
      'dark',
      [
        [-1.6, 1.38, 0.5, 0.0],
        [1.1, 1.4, 0.62, 0.0],
        [3.6, 1.31, 0.47, 0.0],
      ],
      0.43,
    )
    a.form(
      'dark',
      [
        [-1.65, 1.29, 0.14, -0.36],
        [1.6, 1.43, 0.22, -0.36],
        [3.66, 1.28, 0.12, -0.36],
      ],
      0.36,
    )
    a.block('dark', [0, 3.8, 0.95], [2.65, 7.7, 3.2], -0.09, 0.57)
    const token = a.finish('mag')
    token.position.set(0, -11.75, 1.1)
    body.add(token)
    magContact = [0, 3.1, 0.85]
  }
  return { body, muzzle, primary, magContact }
}

function curvedBlade(): HeldArtProp {
  const id = 'knife-t'
  const p: Palette = {
    ...neutral,
    shell: 0x3f3c35,
    metal: 0xbdb6a8,
    trim: 0x655440,
    dark: 0x222729,
  }
  const c = new Sculpt(p)
  // Rounded palm-sized display handle: smoothly changing cross-sections.
  c.form(
    'dark',
    [
      [-6.1, 1.45, 1.56, 0],
      [-4.7, 1.74, 1.69, 0.03],
      [-1.2, 1.59, 1.84, 0.07],
      [2.5, 1.65, 1.9, 0.08],
      [4.9, 1.8, 1.82, 0.03],
      [6.05, 1.46, 1.53, 0],
    ],
    0.28,
  )
  for (let i = 0; i < 6; i++) {
    const z = -3.9 + i * 1.47
    c.form(
      'trim',
      [
        [z - 0.3, 1.63, 1.77, 0.03],
        [z, 1.78, 1.86, 0.03],
        [z + 0.27, 1.63, 1.76, 0.03],
      ],
      0.27,
    )
  }
  c.form(
    'metal',
    [
      [-6.8, 0.94, 2.04, 0.12],
      [-6.05, 1.4, 2.33, 0.07],
      [-5.58, 1.48, 1.99, 0.04],
    ],
    0.2,
  )
  c.form(
    'shell',
    [
      [5.4, 1.65, 1.75, 0.03],
      [6, 1.9, 1.81, 0.02],
      [6.7, 1.63, 1.55, 0.02],
    ],
    0.45,
  )
  // Flat ground facets on both sides meet along the keen edge. Each station
  // gives a contour along the spine and belly, including the clipped point.
  const stations: [number, number, number][] = [
    [-6.64, 1.41, -1.48],
    [-8.11, 1.58, -1.46],
    [-9.13, 1.56, -1.93],
    [-13, 1.79, -2.38],
    [-17, 2.21, -1.84],
    [-21, 2.53, -0.42],
    [-26, 3.51, 3.49],
  ]
  c.blade(stations)
  c.profile(
    'dark',
    [
      [-6.72, -3.48],
      [-5.97, -3.24],
      [-5.86, 2.54],
      [-6.27, 3.18],
      [-6.79, 3.15],
    ],
    2.17,
    0,
    0.12,
  )
  c.ring('metal', [0, 3.03, -6.37], 1.13, 0.203)
  for (const s of [-1, 1]) {
    c.tube('metal', [s * 1.83, 0.11, 4.66], 0.36, 0.18, 'x')
    c.tube('dark', [s * 1.95, 0.11, 4.66], 0.19, 0.06, 'x')
    c.profile(
      'shell',
      [
        [-9, 0.78],
        [-10, 1.23],
        [-17.63, 1.71],
        [-18.41, 1.34],
        [-17, 0.97],
        [-10, 0.37],
      ],
      0.045,
      s * 0.385,
      0.03,
    )
    for (let i = 0; i < 3; i++)
      c.block(
        'dark',
        [s * 0.4, 0.26, -8 + i * 0.31],
        [0.026, 0.85, 0.132],
        -0.24,
        0,
      )
  }
  const body = c.finish(id)
  return { body, muzzle: [0, 0, stations.at(-1)![0]], primary: [0, 0, 0] }
}
export const DUAL_LANE = -30
export interface HeldArtProp {
  body: T.Group
  muzzle: Point
  primary?: Point
  support?: Point
  magContact?: Point
  muzzleUncovered?: Point
}
/** Lightweight homegrown graphic props, composed only on first selection and reused. */
function classicProp(id: 'ak47' | 'usp' | 'knife-ct'): HeldArtProp {
  const source = new T.Group()
  source.name = id
  const build = id === 'ak47' ? ak : id === 'usp' ? usp : knife
  build(source)
  const body = Sculpt.classic(source)
  if (id === 'ak47')
    return {
      body,
      muzzle: [0, 0, -63],
      primary: [0, -7, 1.1],
      support: [0, 0, -26.5],
      magContact: [0, -8, -1.6],
    }
  if (id === 'usp')
    return {
      body,
      muzzle: [0, 0.66, -32.55],
      muzzleUncovered: [0, 0.66, -17],
      primary: [0, -7, 1],
      magContact: [0, -8.7, 1.2],
    }
  return { body, muzzle: [0, 0, -26], primary: [0, 0, 0] }
}
export function makeHeldProp(id: string): HeldArtProp | null {
  const prop = buildProp(id)
  if (prop) shadeWeapon(id, prop.body)
  return prop
}
function buildProp(id: string): HeldArtProp | null {
  if (id === 'ak47' || id === 'usp' || id === 'knife-ct') return classicProp(id)
  if (id === 'knife-t') return curvedBlade()
  if (pistols[id]) {
    const prop = handgun(id)
    if (id === 'dualies') {
      const twin = prop.body.clone(true)
      twin.name = 'twin'
      twin.position.set(DUAL_LANE, -0.8, 1)
      // All child meshes use shared geometry, no duplicate buffers.
      prop.body.add(twin)
    }
    return prop
  }
  return designs[id] ? longProp(id, designs[id]) : null
}
export { makeArenaProp, type ArenaPropKind } from './arena-props'
