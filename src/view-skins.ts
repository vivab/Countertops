// QASR's original screen props. Every contour and coordinate here serves the
// fictional first-person rig and paint style, not an actual equipment design.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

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
// Two deterministic, shared 128px surface tiles. Broad low-contrast stains,
// satin grain, and sparse soft scuffs survive mobile downsampling without
// eye-catching noise. There are no per-object textures or per-frame updates.
function surface(brushed: boolean) {
  const size = 128,
    count = size * size,
    shades = new Float32Array(count),
    heights = new Float32Array(count)
  let seed = brushed ? 1811 : 1209
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const at = y * size + x,
        u = (x / size) * Math.PI * 2,
        v = (y / size) * Math.PI * 2,
        r = rand() - 0.5
      const stain =
        Math.sin(u * 3 + Math.sin(v * 2) + 0.4) * Math.cos(v * 3) +
        0.5 * Math.cos(u * 7 - v * 4)
      const grain = brushed
        ? Math.sin(u * 26 + Math.cos(v * 2) + 0.18 * Math.sin(v * 5))
        : Math.cos(u * 31 - v * 19) * Math.sin(v * 29)
      shades[at] = 238 + 6 * stain + (brushed ? 2 : 2.8) * grain + r * 7
      heights[at] = 0.13 * stain + 0.13 * grain + 0.11 * r
    }
  // Fragmentary drawn scuffs, deliberately subtle; no repeated scratches
  // on a constant diagonal across the entire object.
  for (let i = 0; i < 42; i++) {
    const x = rand() * size,
      y = rand() * size,
      length = 2 + rand() * 11,
      angle = rand() * Math.PI
    for (let d = 0; d < length; d += 0.65) {
      const ix = (Math.round(x + Math.cos(angle) * d) + size) % size,
        iy = (Math.round(y + Math.sin(angle) * d) + size) % size
      const a = iy * size + ix,
        f = Math.sin((d / length) * Math.PI)
      shades[a] = Math.max(
        207,
        Math.min(255, shades[a] + f * (i % 3 === 0 ? 10 : -12)),
      )
      heights[a] -= 0.23 * f
    }
  }
  const albedo = new Uint8Array(count * 4),
    normal = new Uint8Array(count * 4),
    rough = new Uint8Array(count * 4)
  const h = (x: number, y: number) =>
    heights[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x,
        at = i * 4,
        t = Math.max(210, Math.min(255, shades[i]))
      albedo[at] = albedo[at + 1] = albedo[at + 2] = t
      albedo[at + 3] = 255
      const dx = (h(x - 1, y) - h(x + 1, y)) * 0.33,
        dy = (h(x, y - 1) - h(x, y + 1)) * 0.33,
        n = Math.hypot(dx, dy, 1)
      normal.set(
        [128 + (127 * dx) / n, 128 + (127 * dy) / n, 128 + 127 / n, 255],
        at,
      )
      const rv = Math.max(192, Math.min(255, 242 - 1.6 * (t - 238)))
      rough.set([rv, rv, rv, 255], at)
    }
  const tex = (bytes: Uint8Array) => {
    const map = new T.DataTexture(bytes, size, size)
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.magFilter = T.LinearFilter
    map.minFilter = T.LinearMipmapLinearFilter
    map.generateMipmaps = true
    map.anisotropy = 4
    map.needsUpdate = true
    return map
  }
  return { map: tex(albedo), normalMap: tex(normal), roughnessMap: tex(rough) }
}
const matte = surface(false),
  satin = surface(true)
const materials = [
  new T.MeshStandardMaterial({
    vertexColors: true,
    ...matte,
    roughness: 0.82,
    metalness: 0.12,
    normalScale: new T.Vector2(0.45, 0.45),
  }),
  new T.MeshStandardMaterial({
    vertexColors: true,
    ...satin,
    roughness: 0.43,
    metalness: 0.6,
    normalScale: new T.Vector2(0.2, 0.2),
  }),
  new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.19,
    metalness: 0.27,
    envMapIntensity: 1.16,
  }),
]
// Keep downloaded artist colors and topology; the shared finish tile is
// used solely on files whose source had no image textures.
export function applyDownloadedPropFinish(node: T.Object3D, knife = false) {
  if (
    !(node instanceof T.Mesh) ||
    Array.isArray(node.material) ||
    !(node.material instanceof T.MeshStandardMaterial)
  )
    return
  const m = node.material
  if (m.map) return
  const imported = m.name.match(/^downloaded-finish-([012])$/)
  if (!imported) return
  const layer = materials[Number(imported[1])]
  m.map = layer.map
  m.normalMap = layer.normalMap
  m.roughnessMap = layer.roughnessMap
  m.normalScale.copy(layer.normalScale).multiplyScalar(0.82)
  const isMetal = imported[1] === '1'
  // Compress only bright vertex tints: screws/edges and steel should look
  // like worn gray, not bright white dots under desert environment lighting.
  const source = node.geometry.getAttribute('color')
  if (source) {
    const limit = knife && isMetal ? 0.19 : isMetal ? 0.28 : 0.34
    const values = new Float32Array(source.count * 3)
    for (let i = 0; i < source.count; i++) {
      const r = source.getX(i),
        g = source.getY(i),
        b = source.getZ(i)
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
      const factor = lum > limit ? limit / Math.max(1e-6, lum) : 1
      values.set([r * factor, g * factor, b * factor], i * 3)
    }
    node.geometry.setAttribute('color', new T.BufferAttribute(values, 3))
  }
  m.roughness = isMetal ? (knife ? 0.64 : 0.6) : Math.max(m.roughness, 0.78)
  m.metalness = isMetal ? 0.48 : Math.min(m.metalness, 0.2)
  m.envMapIntensity = isMetal ? 0.52 : 0.64
  m.needsUpdate = true
}

type Section = [number, number, number, number]
// Batch by finish rather than painted panel: at most three calls per rigid mesh.
export class Sculpt {
  private bins: T.BufferGeometry[][] = [[], [], []]
  constructor(readonly palette: Palette = neutral) {}
  private add(
    g: T.BufferGeometry,
    color: Paint,
    p: Point = [0, 0, 0],
    rotation: Point = [0, 0, 0],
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
    const base = new T.Color(this.palette[color])
    // Props live either in world-unit space or the held rig's screen-space
    // art units. Both use a visually comparable texel density.
    const extent = new T.Box3()
      .setFromBufferAttribute(pos as T.BufferAttribute)
      .getSize(new T.Vector3())
      .length()
    const density = color === 'lens' ? 0.05 : extent < 1 ? 4.5 : 0.045
    for (let i = 0; i < n; i++) {
      const side = Math.abs(norm.getX(i)),
        top = Math.abs(norm.getY(i)),
        face = Math.abs(norm.getZ(i))
      uv[2 * i] =
        (side > top && side > face ? pos.getZ(i) : pos.getX(i)) * density
      uv[2 * i + 1] =
        (top >= side && top >= face ? pos.getZ(i) : pos.getY(i)) * density
      // Slight value shift around beveled corners is symbolic edge wear.
      const bend = Math.max(0, 1 - Math.max(side, top, face))
      const weight = 1 + (color === 'dark' ? 0.1 : 0.19) * bend
      a[i * 3] = base.r * weight
      a[i * 3 + 1] = base.g * weight
      a[i * 3 + 2] = base.b * weight
    }
    geom.setAttribute('uv', new T.BufferAttribute(uv, 2))
    geom.setAttribute('color', new T.BufferAttribute(a, 3))
    this.bins[color === 'metal' ? 1 : color === 'lens' ? 2 : 0].push(geom)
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
      ? new RoundedBoxGeometry(...s, 1, radius)
      : new T.BoxGeometry(...s)
    this.add(g, c, p, [tilt, 0, 0])
  }
  // A soft chamfered visual shell. Twelve contour samples preserve large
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
      stride = 12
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
        for (let k = 0; k < 3; k++) {
          const theta = a - (k * Math.PI) / 4,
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
  globe(c: Paint, p: Point, r: number) {
    this.add(new T.IcosahedronGeometry(r, 2), c, p)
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
type Design = [ShapeFamily, number, number, number, number, number]
const designs: Record<string, Design> = {
  // Art lengths and paint palette create identifiable first-person silhouettes.
  famas: ['guard', 52, 17, 0x41464a, 0x6a7074, 0x494e4e],
  m4: ['carbine', 58, 17, 0x353a3e, 0x65686c, 0x4a4b4d],
  m4a1: ['rail', 66, 20, 0x36393b, 0x777b7e, 0x464a49],
  akr12: ['guard', 59, 19, 0x373f41, 0x73787b, 0x4c5753],
  galil: ['carbine', 56, 20, 0x444740, 0x747673, 0x626052],
  awp: ['optic', 72, 21, 0x4c513f, 0x646b63, 0x555d4b],
  scout: ['optic', 62, 16, 0x514c41, 0x777771, 0x776b56],
  g3sg1: ['optic', 65, 21, 0x3e4140, 0x737b77, 0x585a50],
  sawedoff: ['short', 37, 12, 0x49423d, 0x77797a, 0x6c4a34],
  nova: ['scatter', 56, 18, 0x3f4547, 0x717579, 0x464b49],
  xm1014: ['scatter', 60, 21, 0x474840, 0x6c706f, 0x51534c],
  spas: ['heavy', 61, 21, 0x383c3e, 0x747679, 0x525652],
  m249: ['drum', 65, 20, 0x414841, 0x787872, 0x53594f],
  mp5: ['compact', 43, 15, 0x373c40, 0x62676b, 0x484d4e],
  mp7: ['rail', 36, 11, 0x41433c, 0x737872, 0x535b51],
  p90: ['bull', 46, 17, 0x4a4b41, 0x747772, 0x5c5b50],
  mac10: ['compact', 32, 12, 0x383c3e, 0x727674, 0x53544d],
  ump45: ['carbine', 45, 16, 0x3a3e42, 0x72767a, 0x55585a],
}
const head = (
  c: Sculpt,
  z: number,
  height: number,
  optic: boolean,
  scale = 1,
) => {
  if (optic) {
    c.block('dark', [0, height - 1, z], [3.3, 3.8, 7])
    c.tube('metal', [0, height, z], 2.65 * scale, 16 * scale, 'z', 20)
    c.tube('dark', [0, height, z - 7 * scale], 3.7 * scale, 5 * scale, 'z', 20)
    c.tube(
      'dark',
      [0, height, z + 7 * scale],
      3.4 * scale,
      3.2 * scale,
      'z',
      20,
    )
    c.tube('metal', [0, height, z + 8.66 * scale], 3.02 * scale, 0.18, 'z', 20)
    c.tube('lens', [0, height, z + 8.7 * scale], 2.75 * scale, 0.45, 'z', 20)
    c.block(
      'metal',
      [-1.42 * scale, height + 1.26 * scale, z + 8.95 * scale],
      [1.04 * scale, 0.26 * scale, 0.12],
    )
    c.block(
      'trim',
      [-0.88 * scale, height + 1.57 * scale, z + 8.95 * scale],
      [0.59 * scale, 0.18 * scale, 0.12],
    )
  } else {
    c.block('dark', [0, height - 0.65, z], [4.4, 1.3, 3.8])
    for (const sign of [-1, 1])
      c.block(
        'dark',
        [sign * 1.53 * scale, height + 0.08, z],
        [0.83, 1.51, 2.2],
        0,
        0.17,
      )
    c.block('metal', [0, height - 0.13, z + 1.86], [1.61, 0.32, 0.18])
  }
}
function longProp(id: string, d: Design) {
  const [family, len, tail, shell, metal, trim] = d
  const p = { ...neutral, shell, metal, trim },
    c = new Sculpt(p)
  const lean = family === 'compact' || family === 'rail',
    boxy = family === 'heavy' || family === 'drum' || family === 'bull'
  const shot = family === 'scatter' || family === 'short' || family === 'heavy'
  const nose = -len,
    front = Math.min(-15, nose + (family === 'optic' ? 24 : lean ? 7 : 13))
  // Shape families are purely visual: narrow arc, long wedge, dense
  // rounded prop and compact slab read differently at held camera angle.
  const dense = family === 'bull' || family === 'drum'
  const profile =
    family === 'drum'
      ? 4.28
      : family === 'bull'
        ? 3.95
        : id === 'mac10'
          ? 3.23
          : id === 'mp5'
            ? 2.31
            : id === 'mp7'
              ? 2.69
              : shot
                ? 2.65
                : lean
                  ? 2.75
                  : 3.18
  const crown =
    id === 'm249'
      ? 4.16
      : id === 'spas'
        ? 3.82
        : id === 'mp5'
          ? 2.9
          : id === 'mac10'
            ? 3.16
            : id === 'mp7'
              ? 3.52
              : dense
                ? 3.15
                : shot
                  ? 3.03
                  : 3.44
  const widthEnd = family === 'bull' ? 3.4 : id === 'mac10' ? 3.0 : 2.36
  c.form(
    'shell',
    [
      [front, family === 'short' ? 2.15 : 2.4, shot ? 2.45 : 2.25, 0.3],
      [front + 2.6, family === 'bull' ? 3.62 : 2.95, crown * 0.85, 0.27],
      [Math.min(-8, front + 4.9), profile, crown * 0.92, 0.17],
      [-7, profile, crown, 0.1],
      [4, profile * 0.92, crown * 0.9, -0.1],
      [7, widthEnd, 2.38, -0.4],
    ],
    family === 'bull' || id === 'mp5' ? 0.34 : 0.24,
  )
  c.form(
    'dark',
    [
      [-15, profile * 0.82, 0.87, 2.4],
      [-8, profile * 0.85, 0.95, crown - 0.76],
      [3, profile * 0.79, 0.94, crown - 0.93],
      [6, widthEnd - 0.22, 0.53, 1.76],
    ],
    0.24,
  )
  const stockWide = family === 'optic' ? 2.8 : dense ? 3.2 : lean ? 1.88 : 2.43
  const stockHeight =
    family === 'short' ? 2.4 : dense ? 3.65 : family === 'optic' ? 3.58 : 2.9
  c.form(
    shot && family === 'short' ? 'trim' : 'dark',
    [
      [4, 2.48, 1.85, -1.12],
      [7.6, stockWide * 0.72, 1.74, -1.78],
      [tail - 2.7, stockWide, stockHeight, -2.35],
      [tail, stockWide * 0.96, stockHeight * 0.94, -2.62],
    ],
    0.23,
  )
  if (family === 'optic')
    c.form('shell', [
      [7, stockWide * 0.7, 1.1, 0.15],
      [tail - 3, stockWide * 0.9, 1.1, 0.44],
      [tail - 1, stockWide * 0.87, 0.9, 0.2],
    ])
  if (dense)
    c.form('shell', [
      [5, 2.78, 1.6, -1.2],
      [tail - 3.1, stockWide, 2.45, -1.42],
      [tail, stockWide * 0.94, 2.16, -1.6],
    ])
  c.block(
    'dark',
    [0, -2.6, tail - 0.35],
    [stockWide * 1.94, stockHeight * 1.85, 0.94],
  )
  c.block('shell', [0, -7.3, 1.7], [3.5, 9.5, 4.25], -0.19)
  // Sculpted grip shell, fine raised texture and dark contact area.
  for (const sign of [-1, 1]) {
    c.block('dark', [sign * 1.72, -7.2, 1.7], [0.32, 6.35, 3.54], -0.19)
    for (let k = 0; k < 4; k++)
      c.block(
        'trim',
        [sign * 1.88, -5.7 - k * 1.05, 1.55 + k * 0.18],
        [0.1, 0.19, 2.32],
        -0.2,
      )
  }
  // Illustrated inset plates and identification ticks read on the near
  // flank, rather than spending detail on surfaces the player never sees.
  const panelX = profile - 0.13
  for (const sign of [-1, 1]) {
    c.block('dark', [sign * panelX, -0.12, -6.5], [0.36, 2.2, 11.5])
    c.block('metal', [sign * (panelX + 0.22), 0.28, -7.8], [0.14, 0.35, 6.2])
    for (let j = 0; j < (id.length % 3) + 2; j++)
      c.block(
        'trim',
        [sign * (panelX + 0.24), -0.72, -3 - j * 0.9],
        [0.16, 0.65, 0.38],
        -0.2,
      )
    c.tube('metal', [sign * 2.52, -2.36, tail - 2.7], 0.52, 0.25, 'x')
  }
  if (!shot && family !== 'bull')
    c.form('dark', [
      [-8, 1.95, 0.16, 3.54],
      [-5, 2.12, 0.19, 3.73],
      [2, 1.94, 0.18, 3.11],
      [3.3, 1.84, 0.12, 3.01],
    ])
  else if (shot) {
    c.form('dark', [
      [-15, 1.8, 0.12, 3.45],
      [-7, 2.04, 0.16, boxy ? 4.1 : 3.77],
      [4, 1.82, 0.14, 3.2],
    ])
    for (let j = 0; j < 3; j++)
      c.block('trim', [0, boxy ? 4.31 : 3.94, -8 - j * 1.35], [2.5, 0.18, 0.38])
  }
  c.form(shot && family === 'short' ? 'trim' : 'dark', [
    [front - 0.5, 2.5, 1.8, -1.1],
    [front + 2, 3.1, 2.2, -1.2],
    [-18, family === 'bull' ? 3.55 : 2.78, 2.05, -1.38],
    [-16, 2.4, 1.9, -1.1],
  ])
  c.tube(
    'metal',
    [0, 0.9, (nose + front) * 0.5],
    family === 'optic' ? 1.5 : shot ? 2.1 : 1.55,
    Math.abs(nose - front),
  )
  c.tube(
    'dark',
    [0, 0.9, nose + 1.3],
    id === 'm4a1' ? 2.9 : 2.05,
    id === 'm4a1' ? 12 : 3.1,
  )
  // Matte contours on the near flank and subtle wear read at mobile scale.
  if (family === 'optic')
    c.form('shell', [
      [front + 2, 2.3, 1.58, -1.22],
      [-22, 2.35, 2.13, -1.41],
      [-16, 2.17, 1.72, -1.2],
    ])
  if (family === 'compact')
    c.form('shell', [
      [front + 1, 2.14, 1.9, 0.18],
      [-14, profile * 0.9, 2.24, 0.25],
      [-8, profile * 0.9, 2.4, 0.42],
    ])
  if (family === 'bull')
    c.form(
      'trim',
      [
        [-31, 2.26, 0.68, -2.0],
        [-22, 3.08, 0.82, -2.5],
        [-8, 2.77, 0.82, -2.25],
      ],
      0.26,
    )
  if (shot)
    c.tube(
      'dark',
      [0, -1.9, (nose + front) * 0.5 + 2],
      1.45,
      Math.max(3, Math.abs(nose - front) - 1),
    )
  const n = family === 'heavy' ? 7 : lean ? 3 : 5
  for (let i = 0; i < n; i++) {
    const z = front + 3 + i * Math.max(1.4, (-12 - front) / (n + 1))
    for (const s of [-1, 1])
      c.block(
        'dark',
        [s * (profile - 0.06), 1.15, z],
        [0.26, 1.22, 1.45],
        -0.16,
      )
  }
  if (family === 'optic')
    head(
      c,
      -11,
      id === 'awp' ? 7.9 : 7,
      true,
      id === 'awp' ? 1.16 : id === 'scout' ? 0.76 : 0.96,
    )
  else if (family === 'guard' || family === 'bull') {
    c.block('dark', [0, 5.2, -4], [2.9, 4.7, 2.8], -0.16)
    c.block('dark', [0, 5.3, -22], [2.8, 4.7, 2.6], 0.18)
    c.form(
      'shell',
      [
        [-23.4, 1.25, 0.58, 6.98],
        [-20, 1.56, 0.66, 7.44],
        [-6, 1.56, 0.65, 7.44],
        [-3.4, 1.24, 0.58, 6.99],
      ],
      0.24,
    )
    if (id === 'akr12')
      c.form('dark', [
        [-20, 1.39, 0.24, 8.12],
        [-7, 1.39, 0.24, 8.12],
      ])
    if (family === 'bull') {
      c.form('dark', [
        [-30, 1.64, 0.33, 3.87],
        [-14, 2.04, 0.45, 4.0],
        [-11, 1.58, 0.36, 3.89],
      ])
      c.tube('lens', [0, 7.6, -5], 0.97, 1.8)
    }
  } else if (!shot) {
    head(
      c,
      -1,
      id === 'mp5' ? 4.55 : id === 'm249' ? 5.72 : id === 'm4' ? 4.78 : 5,
      false,
      id === 'mp5' ? 0.75 : id === 'm249' ? 1.2 : 1,
    )
    if (id === 'mp7')
      c.form(
        'shell',
        [
          [-14, 1.58, 0.82, 3.55],
          [-10, 1.68, 0.74, 3.88],
          [-7, 1.41, 0.63, 3.68],
        ],
        0.27,
      )
    if (id === 'mp5') c.tube('shell', [0, 2.38, -9.6], 1.9, 16.9, 'z', 16)
    if (id === 'm4')
      c.form(
        'shell',
        [
          [-25, 1.86, 1.56, 1.51],
          [-20, 2.13, 1.65, 1.45],
          [-13, 2.03, 1.4, 1.54],
        ],
        0.22,
      )
    if (id === 'galil')
      c.form(
        'trim',
        [
          [-32, 2.19, 1.05, 1.42],
          [-21, 2.37, 1.16, 1.34],
          [-12, 2.11, 1.12, 1.31],
        ],
        0.26,
      )
    c.block('dark', [0, 3.5, front + 0.7], [1.2, 4.6, 1.2])
  } else if (family === 'heavy') {
    for (let i = 0; i < 5; i++)
      c.block('dark', [0, 3.68, -13 - i * 4], [4.4, 0.6, 1])
  }
  if (family === 'rail' || id === 'akr12' || id === 'm249')
    for (let j = 0; j < 6; j++)
      c.block('dark', [0, 3.82, -7 - j * 2.9], [3.65, 0.72, 1.35])
  if (id === 'mac10') c.tube('dark', [0, 0.9, nose + 2.7], 2.65, 12)
  if (id === 'ump45') c.block('trim', [0, -2.65, tail - 1], [4.58, 4.12, 0.85])
  if (id === 'mp7')
    c.form('shell', [
      [front, 2.1, 1.45, -1.1],
      [-19, 2.37, 1.66, -1.3],
      [-13, 2.24, 1.35, -1.06],
    ])
  if (id === 'm249')
    c.form(
      'shell',
      [
        [-13, 3.51, 1.2, 2.9],
        [-8, 3.92, 1.32, 3.08],
        [1, 3.6, 1.31, 2.8],
      ],
      0.24,
    )
  // Animated arcade loading token. Some designs deliberately have no separate token.
  const body = c.finish(id)
  if (!shot && family !== 'bull') {
    const a = new Sculpt(p)
    if (family === 'drum') {
      a.block('dark', [0, -4, 0], [7.8, 10.2, 8.5], 0, 0.48)
      a.block('shell', [0, -9.35, 0], [8.02, 1.06, 8.65])
      for (let j = 0; j < 3; j++)
        a.block('trim', [3.91, -2 - j * 1.95, 0], [0.17, 0.54, 6.8])
    } else {
      const slender = family === 'compact' || (family === 'rail' && len < 40)
      a.block(
        'dark',
        [0, -4.3, 0.6],
        [slender ? 3.2 : 4.15, slender ? 10 : 9.1, slender ? 4.1 : 6],
        -0.14,
      )
      a.block(
        'metal',
        [0, -9.2, 1.2],
        [slender ? 3.45 : 4.4, 1.22, slender ? 4.4 : 6.4],
        -0.14,
      )
    }
    const token = a.finish('mag')
    token.position.set(0, -2.8, -10)
    body.add(token)
  }
  return { body, muzzle: [0, 0.9, nose] as Point }
}
const pistols: Record<string, [number, number, number, number]> = {
  deagle: [23, 0x676c70, 0x777e84, 0x5b5e60],
  p250: [16, 0x414549, 0x777d80, 0x525958],
  dualies: [18, 0x53585a, 0x8c9193, 0x595c5c],
  revolver: [24, 0x57595c, 0x969da0, 0x604735],
}
function handgun(id: string) {
  const [len, shell, metal, trim] = pistols[id]
  const p = { ...neutral, shell, metal, trim },
    c = new Sculpt(p)
  c.block('dark', [0, -6, 1], [3.4, 10.2, 5], -0.17, 0.33)
  for (const s of [-1, 1])
    for (let j = 0; j < 4; j++)
      c.block(
        'trim',
        [s * 1.76, -4.85 - j * 1.32, 1.0 + j * 0.14],
        [0.1, 0.23, 3.12],
        -0.17,
      )
  for (const s of [-1, 1])
    c.block(
      id === 'revolver' ? 'trim' : 'shell',
      [s * 1.73, -7, 1.45],
      [0.42, 6.6, 3.6],
      -0.19,
    )
  c.form('dark', [
    [-len + 3, 1.3, 0.9, -1.2],
    [-len + 5, 1.75, 1.3, -1.2],
    [-4, 1.8, 1.5, -1.3],
    [2, 1.7, 1.4, -1.1],
  ])
  if (id === 'revolver') {
    c.tube('metal', [0, 0.45, -len * 0.62], 1.79, len * 0.76)
    c.tube('metal', [0, 0, -4], 3.03, 5.8, 'z', 16)
    c.tube('dark', [0, 0, -1.18], 2.65, 0.42, 'z', 16)
    c.form('metal', [
      [-len + 1, 1.25, 0.78, 1.45],
      [-7, 1.45, 0.78, 1.45],
      [-1, 1.45, 0.88, 2],
      [3, 1.3, 0.7, 1.2],
    ])
  } else {
    const b = id === 'deagle' ? 2.35 : 1.85
    c.form(
      id === 'deagle' ? 'metal' : 'shell',
      [
        [-len, b * 0.76, 1.22, 1.12],
        [-len + 2, b, 1.76, 1.12],
        [-4, b, 1.81, 1.12],
        [3, b * 0.84, 1.52, 1.08],
      ],
      0.16,
    )
    c.form(
      'dark',
      [
        [-len + 2, b * 0.69, 0.28, 0.14],
        [-8, b * 0.92, 0.28, 0.06],
        [1.8, b * 0.79, 0.34, 0.23],
      ],
      0.18,
    )
    for (let i = 0; i < 7; i++)
      for (const s of [-1, 1])
        c.block(
          'dark',
          [s * (b - 0.05), 1.2, -3.6 + i * 0.72],
          [0.24, 1.45, 0.34],
          -0.2,
        )
    if (id === 'deagle')
      c.form('dark', [
        [-19, 1.01, 0.14, 2.43],
        [-15, 1.12, 0.19, 2.87],
        [-8, 1.02, 0.18, 2.89],
      ])
  }
  head(c, 1, 3, false)
  c.block('trim', [0, 3.13, -len + 1.5], [0.6, 1.05, 1])
  if (id !== 'revolver') {
    c.block('dark', [0, 1.39, 3.12], [2.12, 1.74, 0.34])
    c.block('metal', [0, 1.8, 3.32], [1.24, 0.17, 0.12])
    c.block('dark', [0, 2.97, -6], [2.33, 0.29, 5.4])
  }
  const body = c.finish(id)
  if (id !== 'revolver') {
    const a = new Sculpt(p)
    a.block('dark', [0, -8, 1.32], [2.78, 8, 3.7], -0.17)
    a.block('metal', [0, -12.1, 2.1], [3.4, 0.85, 4.85], -0.17)
    const token = a.finish('mag')
    body.add(token)
  }
  return { body, muzzle: [0, 1.1, -len] as Point }
}
function teamBlade() {
  const c = new Sculpt({
    ...neutral,
    shell: 0x626669,
    metal: 0x7d8388,
    trim: 0x494846,
  })
  c.tube('dark', [0, 0, 0], 1.86, 11.9, 'z', 16)
  for (let j = 0; j < 7; j++)
    c.tube('dark', [0, 0, 4.4 - j * 1.42], 1.9, 0.53, 'z', 16)
  c.block('dark', [0, 0.12, -6.2], [2.35, 7, 0.98], -0.08)
  // Wide, swept outline and contrasting ring pommel distinguish the two team tools.
  c.form(
    'metal',
    [
      [-25, 0.075, 0.13, 4.3],
      [-20, 0.31, 1.57, 1.55],
      [-14, 0.38, 2.41, 0.62],
      [-8, 0.51, 2.34, -0.2],
      [-6.3, 0.5, 1.42, 0.03],
    ],
    0.095,
  )
  c.form('shell', [
    [-25, 0.055, 0.055, 4.26],
    [-20, 0.27, 0.29, 0.3],
    [-14, 0.35, 0.34, -1.58],
    [-8, 0.44, 0.28, -2.28],
    [-6.4, 0.43, 0.22, -1.25],
  ])
  c.tube('metal', [0, 0, 5.75], 2.04, 1.3)
  return { body: c.finish('knife-t'), muzzle: [0, 0, -25] as Point }
}
export const DUAL_LANE = -30
/** Lightweight graphic props, composed only on first selection and reused. */
export function makeHeldProp(id: string) {
  if (id === 'knife-t') return teamBlade()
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
