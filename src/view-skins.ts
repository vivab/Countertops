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
// Original deterministic surface artwork. The paint and polymer swatches
// share one atlas, so switching finish never increases rigid-mesh draw calls.
// Grain, small scuffs, broad patches and gloss vary independently. Everything
// is appearance-only and generated once; no runtime shader or image sources.
type SurfaceKind = 'paint' | 'polymer' | 'satin'
const tileSize = 128
function surfaceTile(kind: SurfaceKind) {
  const size = tileSize, count = size * size
  const shade = new Float32Array(count), height = new Float32Array(count), gloss = new Float32Array(count)
  const satin = kind === 'satin', polymer = kind === 'polymer'
  let seed = satin ? 302431 : polymer ? 49139 : 25193
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  // Periodic multiscale value noise, without hard edges or diagonal grids.
  const fields = [4, 9, 21, 64].map(n => ({ n, p: Float32Array.from({ length: n * n }, random) }))
  const noise = (level: number, x: number, y: number) => {
    const { n, p } = fields[level]
    const u = x * n / size, v = y * n / size, ix = Math.floor(u), iy = Math.floor(v)
    const a = u - ix, b = v - iy, smooth = (f: number) => f * f * (3 - 2 * f)
    const fx = smooth(a), fy = smooth(b)
    const at = (i: number, j: number) => p[((j % n + n) % n) * n + ((i % n + n) % n)]
    return ((at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy) * 2 - 1
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = y * size + x
    const wide = noise(0, x, y), patch = noise(1, x, y), dust = noise(2, x, y), grit = noise(3, x, y)
    // Satin marks follow elongated strokes; dark moulded surfaces carry
    // shorter irregular grit, while paint has softer mottling.
    const stroke = noise(3, x * 0.17, y) * 0.7 + Math.sin(y * Math.PI * 0.82 + noise(1, x, y) * 2) * 0.3
    const micro = satin ? stroke : grit
    shade[at] = (satin ? 231 : polymer ? 230 : 235) + 9 * wide + 7 * patch + 5.3 * dust + (polymer ? 6.5 : satin ? 9 : 5) * micro
    height[at] = 0.1 * wide + 0.13 * patch + (polymer ? 0.17 : 0.25) * dust + (polymer ? 0.28 : satin ? 0.47 : 0.30) * micro
    gloss[at] = (satin ? 124 : polymer ? 218 : 178) + (satin ? 21 : 18) * patch + 12 * dust + 9 * micro
  }
  // Faint interrupted marks, broken at both ends rather than a repeating
  // stripe motif. They alter colour, normal and roughness together.
  for (let i = 0; i < (polymer ? 25 : 52); i++) {
    const x = random() * size, y = random() * size
    const length = 2.2 + random() * (satin ? 17 : 10)
    const angle = satin ? (random() - 0.5) * 0.65 : random() * Math.PI
    const bright = random() > 0.34
    for (let d = 0; d < length; d += 0.52) {
      const ix = Math.round(x + Math.cos(angle) * d), iy = Math.round(y + Math.sin(angle) * d)
      const a = ((iy + size) % size) * size + ((ix + size) % size)
      const f = Math.sin((d / length) * Math.PI) * (0.55 + 0.45 * random())
      shade[a] += f * (bright ? (satin ? 16 : 12) : -17)
      height[a] -= f * 0.30
      gloss[a] += f * (bright ? -14 : 16)
    }
  }
  const colour = new Uint8Array(count * 4), normal = new Uint8Array(count * 4), rough = new Uint8Array(count * 4)
  const h = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (y * size + x) * 4, i = y * size + x
    const lum = Math.max(183, Math.min(255, shade[i]))
    // Minute colour response in worn areas, not a tint that replaces the
    // individual art palette. Colour textures are correctly sampled as sRGB.
    colour.set([lum, Math.min(255, lum + (polymer ? 1 : 0)), Math.min(255, lum + (satin ? 2 : 0)), 255], at)
    const strength = polymer ? 0.53 : 0.76
    const dx = (h(x - 1, y) - h(x + 1, y)) * strength, dy = (h(x, y - 1) - h(x, y + 1)) * strength
    const n = Math.hypot(dx, dy, 1)
    normal.set([128 + 127 * dx / n, 128 + 127 * dy / n, 128 + 127 / n, 255], at)
    const rv = Math.max(85, Math.min(249, gloss[i]))
    rough.set([rv, rv, rv, 255], at)
  }
  return { colour, normal, rough }
}
function texture(bytes: Uint8Array, width: number, colour = false, repeat = true) {
  const map = new T.DataTexture(bytes, width, tileSize)
  map.colorSpace = colour ? T.SRGBColorSpace : T.NoColorSpace
  map.wrapS = map.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}
function surface() {
  const a = surfaceTile('paint'), b = surfaceTile('polymer'), s = surfaceTile('satin')
  const join = (x: Uint8Array, y: Uint8Array) => {
    const out = new Uint8Array(2 * x.length)
    for (let row = 0; row < tileSize; row++) {
      const i = row * tileSize * 4
      out.set(x.subarray(i, i + tileSize * 4), i * 2)
      out.set(y.subarray(i, i + tileSize * 4), i * 2 + tileSize * 4)
    }
    return out
  }
  return {
    matte: {
      map: texture(join(a.colour, b.colour), 2 * tileSize, true, false),
      normalMap: texture(join(a.normal, b.normal), 2 * tileSize, false, false),
      roughnessMap: texture(join(a.rough, b.rough), 2 * tileSize, false, false),
    },
    satin: {
      map: texture(s.colour, tileSize, true),
      normalMap: texture(s.normal, tileSize),
      roughnessMap: texture(s.rough, tileSize),
    },
  }
}
const { matte, satin } = surface()
const materials = [
  new T.MeshStandardMaterial({
    vertexColors: true, ...matte, roughness: 1,
    metalness: 0.13, envMapIntensity: 0.76,
    normalScale: new T.Vector2(0.61, 0.61),
  }),
  new T.MeshStandardMaterial({
    vertexColors: true, ...satin, roughness: 1,
    metalness: 0.69, envMapIntensity: 0.79,
    normalScale: new T.Vector2(0.34, 0.34),
  }),
  new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.24,
    metalness: 0.24, envMapIntensity: 0.82,
  }),
]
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
    // Stable planar projection for the surface swatches. Each sculpted
    // segment fits within a padded atlas cell; on satin the long strokes
    // repeat naturally at constant texel density. No extra UV stream.
    const box = new T.Box3().setFromBufferAttribute(pos as T.BufferAttribute)
    const center = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3())
    const extent = Math.max(1e-4, size.x, size.y, size.z)
    const artUnit = extent < 1 ? 0.01 : 1
    const satin = color === 'metal', lens = color === 'lens'
    const polymer = color === 'dark'
    const density = satin ? 0.055 / artUnit : 0.84 / Math.max(extent, 2.8 * artUnit)
    for (let i = 0; i < n; i++) {
      const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i)
      const side = Math.abs(nx), top = Math.abs(ny), face = Math.abs(nz)
      const x = pos.getX(i) - center.x, y = pos.getY(i) - center.y, z = pos.getZ(i) - center.z
      const aU = (side > top && side > face ? z : x) * density
      const aV = (top >= side && top >= face ? z : y) * density
      if (satin || lens) {
        uv[2 * i] = 0.5 + aU
        uv[2 * i + 1] = 0.5 + aV
      } else {
        uv[2 * i] = (polymer ? 0.75 : 0.25) + aU * 0.5
        uv[2 * i + 1] = 0.5 + aV
      }
      // Small, baked cosmetic edge/light separation. Keep face and inlet
      // values restrained rather than bright uniformly around the outline.
      const bend = Math.max(0, 1 - Math.max(side, top, face))
      const under = Math.max(0, -ny)
      const low = 0.018 * Math.sin(z * 0.22 / artUnit + x * 0.8 / artUnit)
      const weight = (polymer ? 0.88 : satin ? 0.96 : 0.87) * (1 - 0.12 * under + low) + bend * (polymer ? 0.10 : satin ? 0.26 : 0.22)
      const baseI = i * 3
      a[baseI] = base.r * weight
      a[baseI + 1] = base.g * weight
      a[baseI + 2] = base.b * weight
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
type RearArt = 'sweep' | 'wedge' | 'fin' | 'rounded' | 'crest'
type NoseArt = 'slim' | 'satin' | 'wide' | 'pair' | 'oval'
type Design = {
  family: ShapeFamily
  length: number
  tail: number
  width: number
  height: number
  shell: number
  metal: number
  trim: number
  rear: RearArt
  nose: NoseArt
  // Additional cosmetic panel selection, never an equipment specification.
  flourish: 'plain' | 'rib' | 'grain' | 'arc' | 'ribbed' | 'crest'
}
const designs: Record<string, Design> = {
  ak47:    { family:'guard', length:59, tail:20, width:2.55, height:2.48, shell:0x555852, metal:0x71777a, trim:0x64452e, rear:'wedge', nose:'slim', flourish:'grain' },
  famas:   { family:'guard', length:49, tail:11, width:3.24, height:2.65, shell:0x5b6263, metal:0x6a7074, trim:0x454947, rear:'crest', nose:'oval', flourish:'crest' },
  m4:      { family:'carbine', length:54, tail:15, width:2.73, height:2.41, shell:0x4f5653, metal:0x71777a, trim:0x41494b, rear:'wedge', nose:'slim', flourish:'rib' },
  m4a1:    { family:'rail', length:65, tail:21, width:2.44, height:2.18, shell:0x45494b, metal:0x747c82, trim:0x3e454a, rear:'fin', nose:'satin', flourish:'arc' },
  akr12:   { family:'rail', length:57, tail:17, width:2.8, height:2.65, shell:0x565e5b, metal:0x6c7576, trim:0x444c45, rear:'sweep', nose:'wide', flourish:'ribbed' },
  galil:   { family:'carbine', length:53, tail:20, width:2.62, height:2.51, shell:0x5e6256, metal:0x686f70, trim:0x696052, rear:'sweep', nose:'oval', flourish:'grain' },
  awp:     { family:'optic', length:72, tail:21, width:3.1, height:2.7, shell:0x565e49, metal:0x737b77, trim:0x41493e, rear:'rounded', nose:'wide', flourish:'arc' },
  scout:   { family:'optic', length:62, tail:17, width:2.25, height:2.04, shell:0x70695c, metal:0x7c8384, trim:0x5a554a, rear:'wedge', nose:'slim', flourish:'plain' },
  g3sg1:   { family:'optic', length:64, tail:20, width:2.9, height:2.43, shell:0x585f60, metal:0x767d80, trim:0x474e4b, rear:'crest', nose:'satin', flourish:'rib' },
  sawedoff:{ family:'short', length:35, tail:9, width:2.75, height:2.27, shell:0x62615c, metal:0x73797b, trim:0x74503a, rear:'rounded', nose:'pair', flourish:'grain' },
  nova:    { family:'scatter', length:56, tail:17, width:2.66, height:2.3, shell:0x515b60, metal:0x777e81, trim:0x3f4547, rear:'sweep', nose:'oval', flourish:'ribbed' },
  xm1014:  { family:'scatter', length:60, tail:21, width:2.92, height:2.47, shell:0x606357, metal:0x737b78, trim:0x4b5148, rear:'crest', nose:'wide', flourish:'arc' },
  spas:    { family:'heavy', length:57, tail:18, width:3.22, height:2.86, shell:0x555a5d, metal:0x7e8587, trim:0x41484a, rear:'fin', nose:'pair', flourish:'ribbed' },
  m249:    { family:'drum', length:64, tail:20, width:3.5, height:3.1, shell:0x606957, metal:0x7c837e, trim:0x4c5348, rear:'rounded', nose:'wide', flourish:'crest' },
  mp5:     { family:'compact', length:42, tail:15, width:2.33, height:2.12, shell:0x505b60, metal:0x717b81, trim:0x42494d, rear:'fin', nose:'oval', flourish:'arc' },
  mp7:     { family:'rail', length:35, tail:11, width:2.65, height:2.33, shell:0x666a5e, metal:0x747c79, trim:0x4d554c, rear:'wedge', nose:'satin', flourish:'rib' },
  p90:     { family:'bull', length:43, tail:15, width:3.31, height:2.84, shell:0x676851, metal:0x747a74, trim:0x515849, rear:'rounded', nose:'oval', flourish:'arc' },
  mac10:   { family:'compact', length:31, tail:8, width:3.1, height:2.45, shell:0x545e60, metal:0x717d82, trim:0x444c50, rear:'crest', nose:'wide', flourish:'plain' },
  ump45:   { family:'compact', length:45, tail:18, width:2.79, height:2.6, shell:0x576065, metal:0x747d81, trim:0x434a4f, rear:'sweep', nose:'slim', flourish:'crest' },
}
// An ornamental raised crown. It does not expose a working aperture or mechanism.
const head = (
  c: Sculpt,
  z: number,
  height: number,
  optic: boolean,
  scale = 1,
) => {
  if (optic) {
    c.form('dark', [
      [z - 4.7 * scale, 1.05 * scale, 0.8, height - 2.4],
      [z + 4.7 * scale, 1.4 * scale, 0.87, height - 2.4],
    ], 0.42)
    c.form('dark', [
      [z - 9 * scale, 2.64 * scale, 2.64 * scale, height],
      [z - 7.3 * scale, 3.04 * scale, 3.04 * scale, height],
      [z - 4.2 * scale, 2.37 * scale, 2.37 * scale, height],
      [z + 3.6 * scale, 2.22 * scale, 2.22 * scale, height],
      [z + 7.6 * scale, 2.76 * scale, 2.76 * scale, height],
      [z + 8.6 * scale, 2.58 * scale, 2.58 * scale, height],
    ], 0.94)
    c.tube('dark', [0, height, z + 6.7 * scale], 2.83 * scale, 1.9 * scale, 'z', 24)
    c.tube('metal',[0,height,z+8.49*scale],2.20*scale,.19,'z',24)
    c.tube('lens', [0, height, z + 8.67 * scale], 2.02 * scale, 0.21, 'z', 24)
    c.block('metal', [-0.75 * scale, height + 1.17 * scale, z + 8.81 * scale], [0.8 * scale, 0.16 * scale, 0.06], 0, 0.03)
  } else {
    c.form('dark', [
      [z - 1.5 * scale, 1.65 * scale, 0.42, height - 0.44],
      [z - 0.65 * scale, 1.75 * scale, 0.8 * scale, height - 0.26],
      [z + 1.45 * scale, 1.36 * scale, 0.62, height - 0.31],
    ], 0.38)
    c.form('trim', [
      [z - 0.8, 0.82 * scale, 0.13, height + 0.52 * scale],
      [z + 1.12 * scale, 0.68 * scale, 0.13, height + 0.48 * scale],
    ], 0.38)
  }
}
function longProp(id: string, d: Design) {
  const {family, length: len, tail, width:w, height:h, rear, nose:noseArt, flourish} = d
  const muted = (n:number,f:number)=>{const channel=(k:number)=>Math.round(((n>>k)&255)*f);return channel(16)<<16|channel(8)<<8|channel(0)}
  const p = { ...neutral, dark: family === 'bull' ? 0x262b29 : 0x242729,
    shell: muted(d.shell, family==='optic' ? .72 : .70), metal: muted(d.metal,.73),
    trim: muted(d.trim, flourish==='grain' ? .78 : .68), lens:0x1e3538 },
    c = new Sculpt(p)
  const shot = family === 'scatter' || family === 'short' || family === 'heavy'
  const dense = family === 'bull' || family === 'drum'
  const nose = -len
  const noseArtParts:T.Group[]=[]
  const frontLift = family === 'optic' ? (id === 'scout' ? 23 : 19)
    : id === 'm4a1' ? 18 : id === 'm4' ? 12 : id === 'ak47' ? 13
      : dense ? 5 : family === 'short' ? 5 : family === 'rail' ? 10 : 8
  const front = Math.min(-20, nose + frontLift)
  const bow = Math.min(-18, front + 4)
  const centralTall = id==='famas' ? 1.12 : family==='drum' ? 1.20 : family==='bull' ? 1.10
    : id==='mac10' ? 1.14 : id==='m4' ? .97 : id==='m4a1' ? .83 : family==='optic' ? .86 : .96
  const centralLow = id==='m4a1' ? -.28 : id==='mac10' ? .15 : 0
  // Two overlapping sculpted volumes: a compact central shell and a
  // differently contoured fore-shell. Color seams are shallow and flush.
  // This breaks the uniform capsule silhouette of the early art pass.
  const fw = w*(family === 'optic' ? .74 : id === 'm4a1' ? .65
    : id === 'm4' || id === 'ak47' ? .82 : family === 'short' ? .96
      : family === 'bull' ? .83 : family === 'drum' ? 1.07
      : family === 'compact' ? .84 : .91)
  const fh = h*(family === 'optic' ? .62 : id === 'm4a1' ? .69
    : id === 'm4' ? .83 : family === 'drum' || family === 'heavy' ? 1.00
      : family === 'bull' ? .80 : .79)
  const middle = Math.max(front+3.1,-21)
  const forePaint = flourish==='grain' ? 'trim' : id==='m4a1'||family==='compact'||id==='m4' ? 'dark' : family==='bull' ? 'shell' : 'trim'
  // Distinct exterior display contours, selected per virtual art family.
  // Values belong only to the arbitrary screen-space mesh rig.
  const midFore=(front+middle)*.5
  const sculptedFront: Section[] = id==='ak47' ? [
    [front,fw*.58,fh*.62,.18],[front+2.6,fw*.77,fh*.87,.2],
    [midFore,fw*1.04,fh*1.08,-.06],[middle-2.0,fw*.94,fh*.95,-.10],
    [middle+.52,fw*.66,fh*.57,-.14],
  ] : id==='m4' ? [
    [front,fw*.48,fh*.47,.39],[front+1.4,fw*.78,fh*.73,.25],
    [front+3.4,fw*.93,fh*.94,.13],[midFore,fw*.98,fh*.90,.07],
    [middle-1.6,fw*.76,fh*.64,.21],[middle+.52,fw*.61,fh*.53,.17],
  ] : id==='m4a1' ? [
    [front,fw*.67,fh*.35,.46],[front+2.0,fw*.94,fh*.60,.29],
    [midFore,fw*.91,fh*.66,.14],[middle-2,fw*.83,fh*.74,.08],
    [middle+.52,fw*.60,fh*.48,.18],
  ] : family==='bull' ? [
    [front,fw*.62,fh*.78,.02],[front+1.9,fw*.87,fh*.98,-.10],
    [midFore,fw*1.08,fh*1.30,-.31],[middle-2.0,fw*1.12,fh*1.15,-.24],
    [middle+.52,fw*.92,fh*.81,-.13],
  ] : family==='optic' ? [
    [front,fw*.30,fh*.33,.36],[front+2.1,fw*.57,fh*.55,.27],
    [midFore,fw*.84,fh*.70,.06],[middle-2.0,fw*.99,fh*.81,-.12],
    [middle+.52,fw*.80,fh*.64,-.20],
  ] : family==='drum'||family==='heavy' ? [
    [front,fw*.48,fh*.43,.49],[front+2.4,fw*.94,fh*.77,.23],
    [midFore,fw*1.04,fh*.98,-.05],[middle-1.9,fw*.99,fh*1.05,-.13],
    [middle+.52,fw*.84,fh*.79,-.08],
  ] : shot ? [
    [front,fw*.55,fh*.41,.35],[front+1.5,fw*.85,fh*.69,.21],
    [midFore,fw*.93,fh*.87,-.09],[middle-2.2,fw*.97,fh*.82,-.15],
    [middle+.52,fw*.75,fh*.58,-.16],
  ] : [
    [front,fw*.47,fh*.47,.45],[front+1.10,fw*.87,fh*.78,.24],
    [midFore,fw*1.02,fh*(family==='rail'?.82:1.04),.07],
    [middle+.52,fw*.70,fh*.67,-.10],
  ]
  c.form(forePaint,sculptedFront, family==='bull'?.29:family==='optic'?.27:.16)
  // Upper and lower visual silhouette steps deliberately use different heights
  // and taper styles. Material boundaries are shaped, not just paint swaps.
  const tall=centralTall, lo=centralLow
  const core: Section[] = id==='ak47' ? [
    [middle-1.6,w*.64,h*.62,.23+lo],[middle+.1,w*.86,h*.77,.14+lo],
    [-15.3,w*.91,h*.80,.12+lo],[-10.5,w*.94,h*.84,.03+lo],
    [-5.0,w*.84,h*.77,-.04+lo],[.7,w*.69,h*.60,-.18+lo],[5.1,w*.52,h*.46,-.20+lo],
  ] : id==='m4' ? [
    [middle-1.5,w*.60,h*.59,.28+lo],[middle+.1,w*.89,h*.76,.14+lo],
    [-14,w*.92,h*.78,.09+lo],[-10.1,w*.95,h*.82,-.07+lo],
    [-7.3,w*.86,h*.63,-.29+lo],[-3.4,w*.91,h*.79,-.17+lo],
    [1.4,w*.72,h*.63,-.24+lo],[5.1,w*.48,h*.43,-.29+lo],
  ] : id==='m4a1' ? [
    [middle-1.6,w*.61,h*.57,.21+lo],[middle+.1,w*.82,h*.72,.16+lo],
    [-14.6,w*.86,h*.72,.15+lo],[-9.4,w*.89,h*.70,.10+lo],
    [-4.7,w*.91,h*.85,.08+lo],[1.3,w*.77,h*.71,-.06+lo],[5.1,w*.50,h*.44,-.16+lo],
  ] : family==='bull' ? [
    [middle-1.6,w*.71,h*.86,.10+lo],[middle+.1,w*.98,h*1.08,.04+lo],
    [-13.4,w*1.04,h*1.18,-.21+lo],[-8,w*1.10,h*1.23,-.33+lo],
    [-3.6,w*1.04,h*1.1,-.38+lo],[1.4,w*.83,h*.84,-.19+lo],[5.1,w*.65,h*.70,-.34+lo],
  ] : family==='drum'||family==='heavy' ? [
    [middle-1.6,w*.71,h*.67,.05+lo],[middle+.1,w*.89,h*.80,.16+lo],
    [-14,w*1.02,h*.98*tall,.0+lo],[-8,w*1.05,h*.99*tall,-.12+lo],
    [-3.6,w*.87,h*.86*tall,-.08+lo],[1.4,w*.77,h*.71*tall,-.16+lo],[5.1,w*.60,h*.51*tall,-.20+lo],
  ] : family==='optic' ? [
    [middle-1.6,w*.54,h*.42,.23+lo],[middle+.1,w*.83,h*.68,.14+lo],
    [-13.4,w*.92,h*.78*tall,.05+lo],[-8,w*.89,h*.79*tall,.02+lo],
    [-3.6,w*.84,h*.69*tall,-.08+lo],[1.4,w*.74,h*.57*tall,-.14+lo],[5.1,w*.50,h*.40*tall,-.23+lo],
  ] : [
    [middle-1.6,w*.64,h*.68,.16+lo],[middle+.1,w*.94,h*.82*tall,.16+lo],
    [-13.4,w*.96,h*.90*tall,.04+lo],[-8,w,h*.98*tall,-.05+lo],
    [-3.6,w*.89,h*.88*tall,-.08+lo],[1.4,w*.79,h*.76*tall,-.18+lo],[5.1,w*.58,h*.50*tall,-.27+lo],
  ]
  c.form('shell', core, family==='bull'?.30:family==='compact'?.24:.15)
  const crownPaint:Paint=flourish==='grain'?'dark':family==='optic'?'trim':'dark'
  if (id==='ak47') c.form(crownPaint,[[middle-1,w*.58,.40,h*.65],
    [middle+1,w*.75,.58,h*.78],[-12.6,w*.83,.70,h*.81],
    [-6,w*.79,.58,h*.77],[2.5,w*.55,.27,h*.59]],.25)
  else if (id==='m4') c.form(crownPaint,[[middle-.8,w*.55,.24,h*.65],
    [middle+.8,w*.71,.33,h*.78],[-14,w*.78,.42,h*.80],[-7.6,w*.75,.44,h*.76],
    [-4.5,w*.70,.30,h*.69],[2.1,w*.49,.14,h*.58]],.18)
  else if (id==='m4a1') c.form(crownPaint,[[middle+.2,w*.56,.22,h*.63],
    [-14.8,w*.68,.48,h*.84],[-9.2,w*.71,.47,h*.86],[-4.3,w*.73,.57,h*.96],
    [2,w*.54,.30,h*.68]],.20)
  else if (family==='bull') c.form('dark',[[-15.3,w*.66,.25,h*1.02],
    [-12.1,w*.87,.37,h*1.11],[-4.4,w*.79,.40,h*1.13],[2.1,w*.61,.27,h*.83]],.27)
  else if (family==='drum'||family==='heavy') c.form('dark',[[middle-.3,w*.55,.26,h*.71],
    [-14.2,w*.85,.38,h*.99],[-8.3,w*.91,.42,h*1.02],[-2.8,w*.69,.29,h*.86],
    [2.4,w*.51,.17,h*.60]],.18)
  else if(family!=='optic') c.form('trim',[[middle+.3,w*.48,.18,h*.70],
    [-11.2,w*.68,.27,h*.92],[-4.9,w*.72,.32,h*.82],[1.8,w*.44,.14,h*.60]],.23)
  const yokeStart = Math.min(front + 1.2, -24)
  const yokeEnd = -13
  c.form(flourish === 'grain' ? 'trim' : 'dark', [
    [yokeStart, fw*.58, fh*.27, -fh*.59],
    [yokeStart+1.8, fw*.69, fh*.29, -fh*.70],
    [Math.min(-19,yokeStart+4.4), fw*.79, fh*.40, -fh*.79],
    [-19, fw*.81, fh*.41, -fh*.74],
    [yokeEnd, w*.66, h*.29, -h*.66],
  ], .68)
  // Some shells feature a distinctive rounded lower bulge or tapered
  // undercut silhouette; the arm frame remains the same.
  if (family==='drum' || family==='bull' || family==='heavy')
    c.form('shell', [[-20,w*.75,h*.43,-h*.56],[-14,w*.99,h*.74,-h*.62],
      [-7,w*.93,h*.71,-h*.68],[2,w*.64,h*.39,-h*.58]], .61)
  else if (family==='optic')
    c.form('trim',[[-32,fw*.83,.47,-fh*.62],[-25,fw*.96,.56,-fh*.69],
      [-17,w*.71,.48,-h*.55]],.57)
  // Per-family exterior accents follow the sculptural shell: e.g. warm
  // grain tones, long slate facets, patterned ribs, or an elliptical panel.
  // These are static decorative surfaces, not functional details.
  if (id==='m4') c.form('shell', [[front+1.6,fw*.58,fh*.38,-fh*.28],
    [(front+middle)*.5,fw*.93,fh*.48,-fh*.36],[middle-.4,fw*.82,fh*.37,-fh*.25]],.73)
  if (id==='m4a1') c.form('shell', [[front+2,fw*.69,fh*.18,fh*.56],
    [(front+middle)*.5,fw*.83,fh*.31,fh*.47],[middle-.9,fw*.63,fh*.19,fh*.48]],.48)
  if (id==='ak47') c.form('dark', [[front+.4,fw*.65,fh*.24,fh*.75],
    [front+2.6,fw*.78,fh*.42,fh*.77],[-19,fw*.70,fh*.25,fh*.69]],.63)
  if (id==='famas'||id==='p90') c.form('trim',[[-14,w*.99,h*.35,-h*.78],
    [-6,w*1.03,h*.42,-h*.81],[2,w*.78,h*.32,-h*.69]],.71)
  if (family==='drum') c.form('trim',[[-20,w*.87,h*.56,-h*.92],[-13,w*1.00,h*.63,-h*.82],
    [-7,w*.93,h*.59,-h*.84]],.71)
  if (id==='mac10') c.form('dark',[[-15,w*.84,h*.31,h*.91],[-8,w*.76,h*.53,h*.8],
    [1,w*.67,h*.48,h*.82]],.63)
  // Art-direction: a shallow stepped face and flowing colour seam. These
  // solid overlapping exterior surfaces are cosmetic, not assembled mechanics.
  const tierWidth = w * ((family==='drum'||family==='bull') ? .88 : .78)
  const tierHeight = h * (family==='optic' ? .22 : .32)
  c.form('dark', [[middle-.42,tierWidth*.53,tierHeight*.36,h*.77],
    [middle+1.15,tierWidth*.87,tierHeight*.9,h*.88],[-12,tierWidth,tierHeight,h*.92],
    [-6,tierWidth*.96,tierHeight*.85,h*.91],[.5,tierWidth*.60,tierHeight*.45,h*.70]], .22)
  const lowerColor: Paint = flourish==='grain'?'trim':'dark'
  if (family!=='short') c.form(lowerColor, [[middle+.3,w*.56,h*.17,-h*.7],
    [-13.4,w*.91,h*.24,-h*.81],[-7.6,w*.84,h*.20,-h*.89],[-2,w*.56,h*.12,-h*.75]],.28)
  if (family==='rail'||family==='compact') c.form('trim', [[front+1.4,fw*.63,fh*.14,fh*.66],
    [front+3.4,fw*.83,fh*.16,fh*.82],[(front+middle)*.5,fw*.87,fh*.14,fh*.85],
    [middle-.6,fw*.55,fh*.1,fh*.67]],.23)
  // The accent stripe and long highlight follow the original contours.
  if (family==='optic'||family==='bull') c.form(flourish === 'grain' ? 'trim' : 'dark', [
    [middle-.45, w*.47, .16, h*.62],
    [middle+1.7, w*.61, .24, h*.75],
    [-12, w*.69, .31, h*.81],
    [-4, w*.63, .27, h*.77],
    [2, w*.42, .16, h*.60],
  ], .28)
  // The decorative nose is a sealed continuation of the silhouette.
  const lenFront = front - nose
  if (noseArt === 'pair') {
    for (const sign of [-1,1]) {
      const dome = new Sculpt(p)
      dome.form('dark', [
        [nose, w*.30, h*.52, .45],
        [nose+1.4, w*.39, h*.65, .45],
        [front+.8, w*.43, h*.67, .45],
        [front+2.6, w*.32, h*.48, .36],
      ], .87)
      const part = dome.finish('sculpted-front')
      part.position.x = sign*w*.40
      // Assembled separately below at finish; no mechanical apertures.
      noseArtParts.push(part)
    }
  } else {
    const radius = id==='ak47'?.31:id==='m4'?.37:id==='m4a1'?.31:family==='optic'?.32:noseArt === 'slim' ? .40 : noseArt === 'wide' ? .56 : noseArt === 'satin' ? .39 : .50
    c.form(noseArt === 'oval' ? 'trim' : 'dark', [
      [nose, w*radius*.91, h*radius*.92, .57],
      [nose+1, w*radius, h*radius, .58],
      [nose+lenFront*.45, w*radius, h*radius, .58],
      [front-1.6, w*radius*1.12, h*radius*1.1, .53],
      [front+1.5, w*.49, h*.54, .31],
    ], .91)
    c.form('dark', [
      [nose+.65,w*radius*.94,h*radius*.95,.57],
      [nose+1.65,w*radius*1.04,h*radius*1.04,.57],
      [nose+2.35,w*radius,h*radius,.57],
    ], .88)
  }
  // Seamless aft shell; five distinct flowing profiles and matching soft
  // bumper panels make different item silhouettes recognizable on phones.
  const tw = w * (family==='bull' ? 1.15 : rear === 'fin' ? .61 : rear === 'rounded' ? .88 : .75)
  const th = h * (family==='bull' ? 1.34 : id==='m4a1' ? 1.17 : rear === 'rounded' ? 1.06 : rear === 'crest' ? 1.05 : rear === 'fin' ? 1.10 : .85)
  const tailColor = flourish === 'grain' ? 'trim' : family==='bull' ? 'shell' : 'dark'
  const neckW=w*.49, neckH=h*.39
  const shapes: Record<RearArt, Section[]> = {
    sweep: [[2.3,w*.65,h*.49,-.50],[4.4,neckW,neckH,-.72],[tail*.57,tw*.59,th*.52,-1.02],[tail-2.4,tw,th,-1.59],[tail,tw*.85,th*.88,-1.64]],
    wedge: [[2.3,w*.62,h*.48,-.42],[4.3,neckW,neckH,-.58],[tail*.56,tw*.66,th*.60,-1.10],[tail-2.4,tw,th,-1.73],[tail,tw*.84,th*.88,-1.73]],
    fin: [[2.3,w*.51,h*.38,-.31],[4.6,w*.40,h*.27,-.32],[tail*.61,tw*.50,th*.38,-.57],[tail-4.1,tw*.66,th*.63,-1.28],[tail-1.7,tw,th*1.08,-1.83],[tail,tw*.80,th*.92,-1.81]],
    rounded: [[2.3,w*.70,h*.65,-.48],[6,tw*.82,th*.75,-.91],[tail*.66,tw,th,-1.47],[tail-1.3,tw*.92,th*.91,-1.69],[tail,tw*.67,th*.70,-1.65]],
    crest: [[2.3,w*.60,h*.48,-.50],[4.3,neckW,neckH,-.63],[tail*.64,tw*.66,th*.69,-1.13],[tail-1.6,tw,th,-1.70],[tail,tw*.84,th*.84,-1.74]],
  }
  if(family==='bull') shapes.rounded=[
    [2.3,w*.87,h*.82,-.38],[5.1,tw*.98,th*.93,-.62],[tail*.66,tw,th,-.98],
    [tail-1.35,tw*.96,th*.95,-1.25],[tail,tw*.79,th*.84,-1.28],
  ]
  if(id==='ak47') shapes.wedge=[
    [2.3,w*.56,h*.45,-.41],[4.6,neckW,neckH,-.51],[tail*.47,tw*.65,th*.64,-1.11],
    [tail-2.7,tw,th,-1.54],[tail,tw*.90,th*.93,-1.57],
  ]
  if(id==='m4'||id==='m4a1'||id==='mp5'||id==='ump45') {
    // Two separately sealed ornamental sweeps leave an airy sculpted
    // silhouette for the game camera. No actual mechanism or internal cavity.
    const fineRear=id==='m4a1'||id==='mp5'
    const z0=4.4,z1=Math.max(6.7,tail*.48),z2=tail-2.2
    c.form('dark',[[2.3,w*.55,h*.29,.17],[z0,neckW*.75,neckH*.58,.20],
      [z1,tw*.40,th*.30,.23],[z2,tw*.71,th*.39,.04],[tail,tw*.70,th*.34,-.17]],.18)
    c.form(fineRear?'dark':'trim',[[3.8,w*.41,h*.18,-.88],
      [Math.max(5.2,tail*.38),tw*.39,th*.16,-1.30],
      [tail*.73,tw*.54,th*.20,-2.14],[tail-1.6,tw*.79,th*.31,-2.57],
      [tail,tw*.74,th*.29,-2.71]],.16)
    c.form('dark',[[tail-2.6,tw*.68,th*.88,-1.02],[tail-1.1,tw*.96,th*1.05,-1.28],
      [tail+.2,tw*.88,th*.92,-1.40]],.22)
    if(!fineRear)c.form('shell',[[z0,neckW*.65,neckH*.25,-.95],
      [z1,tw*.43,th*.18,-1.37],[tail-3.5,tw*.48,th*.14,-2.27]],.16)
  } else c.form(tailColor, shapes[rear], rear === 'rounded' ? .43 : .22)
  c.form('dark', [
    [tail-1.3, tw*.89, th*.89, family==='bull' ? -1.28 : id==='ak47' ? -1.57 : -1.72],
    [tail-.45, tw*.93, th*.91, family==='bull' ? -1.28 : id==='ak47' ? -1.57 : -1.72],
    [tail+.34, tw*.79, th*.76, family==='bull' ? -1.28 : id==='ak47' ? -1.57 : -1.72],
  ], .45)
  if ((rear === 'fin'||rear === 'crest'||family==='optic') && !['m4','m4a1','mp5','ump45'].includes(id))
    c.form('trim', [
      [Math.max(3,tail*.44),tw*.55,.36, .12],
      [tail*.76,tw*.77,.48,.17],
      [tail-.8,tw*.76,.39,-.06],
    ], .4)
  // Graphic trim on the rear sculpted flank uses darker palette and subtle
  // edge sheen; its geometry is only a cosmetic panel.
  if(tail>12 && family!=='short' && !['m4','m4a1','mp5','ump45'].includes(id)) for(const sign of [-1,1]) {
    const z = tail-3.1, x = sign*tw*.93
    c.block('trim',[x,-1.7,z],[.14,th*.81,3.8],-.10,.055)
    c.block('dark',[x+sign*.07,-1.56,z-.08],[.06,th*.48,2.68],-.10,0)
    c.block('metal',[x+sign*.075,-1.23,z+.02],[.045,.10,2.1],-.10,0)
  }
  // Original grip art follows the animation hand, not a physical design.
  c.block('dark', [0,-5.7,1.45], [3.72,8.75,4.35], -.19, .8)
  c.block(flourish === 'grain' ? 'trim' : 'shell', [0,-9.6,2.12], [3.51,2.3,4.1], -.19, .57)
  for (const s of [-1,1]) {
    c.block('trim', [s*1.77,-6.2,1.62], [.36,6.1,3.54], -.19, .15)
    for (let j=0;j<3;j++)
      c.block('dark', [s*1.98,-5.4-j*1.4,1.58+j*.23], [.09,.2,2.28], -.19, .04)
    // Shallow industrial surface graphics follow the silhouette and are
    // nonfunctional, solid decoration. Distinct asymmetry gives a model
    // its own identity without borrowing real component geometry.
    const face = s*w*(family==='bull'?1.04:id==='m4a1'?.87:id==='m4'?.91:id==='ak47'?.91:family==='optic'?.89:.96)
    const inset = face+s*.086
    const fine = (paint:Paint, y:number,z:number,sy:number,sz:number,tilt=0) =>
      c.block(paint,[inset,y,z],[.06,sy,sz],tilt,0)
    const panelZ = id==='m4a1' ? -9.9 : family==='optic' ? -10.6 : -8.7
    const panelLen = id==='m4a1' ? 9.0 : family==='compact' ? 4.7 : family==='drum' ? 8.5 : 6.2
    c.block('dark',[face, h*.14,panelZ],[.15,h*.64,panelLen],-.025,.052)
    fine('trim',h*.37,panelZ,.10,panelLen*.82)
    fine('trim',-h*.13,panelZ+.15,.085,panelLen*.55)
    // Broad, clearly legible layered facets in the silhouette, rather than
    // one smooth plastic wall. Thin solid overlays are purely surface art.
    if(id==='m4'||id==='m4a1'||id==='ak47'||family==='compact') {
      const broad=id==='m4a1'?11.8:id==='ak47'?10.1:id==='m4'?10.8:8.2
      const offset=id==='m4a1'?-9.2:id==='ak47'?-10.0:-8.8
      const raised=face+s*.015
      c.block('dark',[raised,-h*.19,offset],[.18,h*.62,broad],.03,.07)
      c.block('metal',[raised+s*.105,-h*.03,offset-.65],[.07,h*.10,broad*.86],.04,0)
      c.block('trim',[raised+s*.10,-h*.43,offset+.3],[.08,h*.12,broad*.72],.03,0)
      // Large segmented raised upper plane creates a visible highlight seam.
      c.block(id==='ak47'?'trim':'shell',[face+s*.045,h*.43,offset-.65],
        [.21,h*.28,broad*.68],-.025,.08)
      c.block('dark',[face+s*.135,h*.56,offset-.25],[.10,h*.115,broad*.60],-.025,.032)
      if(id==='m4a1'||id==='m4') for(let j=0;j<4;j++)
        c.block('metal',[raised+s*.12,-h*.30,offset-broad*.30+j*.66],[.05,h*.29,.13],-.28,0)
    }
    // Distinct graphic engraving and small edge highlights, with muted colour.
    if (flourish==='rib'||flourish==='ribbed'||family==='rail') {
      for(let j=0;j<(flourish==='ribbed'?5:4);j++)
        fine(j===0?'trim':'metal',h*.16,panelZ-panelLen*.32+j*.58,h*.34,.17,-.27)
    } else if (flourish==='arc') {
      fine('metal',h*.16,panelZ-.7,.22,panelLen*.49,.14)
      fine('trim',h*.02,panelZ+1.3,.12,panelLen*.28,-.09)
    } else if (flourish==='grain') {
      fine('metal',h*.16,panelZ-.8,.17,panelLen*.40,.06)
      fine('trim',h*.01,panelZ+1.0,.13,panelLen*.37,-.06)
    } else if (flourish==='crest') {
      fine('trim',h*.16,panelZ-1.0,.16,panelLen*.39)
      for(let j=0;j<3;j++) fine('metal',h*.10,panelZ+.6+j*.43,.21,.17,-.28)
    } else {
      fine('trim',h*.18,panelZ-.45,.22,panelLen*.58)
    }
    // Beveled contrast seam, stylised contour panel near the decorative fore-shell.
    // Kept visibly separate from existing geometry and away from the hands.
    if (front < -25) {
      const z = front+Math.min(5.5,(middle-front)*.32)
      const x = s*fw*1.015
      const n = Math.min(7.5, Math.max(2.4,(middle-front)*.35))
      c.block('dark',[x,-.12,z],[.12,fh*.67,n],-.04,.04)
      c.block('trim',[x+s*.065,fh*.16,z],[.055,.10,n*.82],-.04,0)
      if(family!=='optic') for(let j=0;j<3;j++)
        c.block('trim',[x+s*.07,-.19,z-n*.27+j*n*.27],[.05,fh*.27,.21],-.22,0)
    }
    // Original pattern families, all graphic accents on the flank rather
    // than a recurring identical dark rectangle.
    const flank = s*w*(family==='bull'?1.03:id==='m4a1'?.87:id==='m4'?.90:family==='optic'?.86:.91)
    if (flourish==='grain') {
      c.block('trim',[flank,-.15,-7],[.19,h*.44,7.3],-.04,.08)
      c.block('metal',[flank+s*.1,.34,-8.7],[.08,.18,4.0],.07,.03)
    } else if (flourish==='arc') {
      c.block('dark',[flank,-.1,-8.6],[.21,h*.58,5.2],.18,.09)
      c.block('dark',[flank,-.4,-3.6],[.16,h*.38,3.8],-.10,.07)
      c.block('trim',[flank+s*.1,.21,-7.2],[.08,.24,3.4],.13,.03)
    } else if (flourish==='crest') {
      c.block('dark',[flank,-.26,-9.6],[.28,h*.52,6.8],-.1,.1)
      c.block('trim',[flank,-.0,-3.8],[.16,h*.44,3.2],.22,.07)
    } else if (flourish==='ribbed') {
      for(let j=0;j<4;j++) c.block('dark',[flank,-.12,-4-j*1.6],[.15,h*.58,.56],-.22,.06)
      c.block('trim',[flank,.5,-10],[.12,.19,4.8],0,.04)
    } else if (flourish==='rib') {
      c.block('dark',[flank,-.30,-7.3],[.18,.56,6.7],.04,.08)
      c.block('dark',[flank,.48,-6.8],[.13,.23,5.6],.04,.05)
    } else {
      c.block('trim',[flank,-.30,-7.3],[.13,.48,5.4],-.07,.05)
    }
    if((id==='ak47'||id==='m4'||id==='m4a1'||family==='heavy'||family==='drum') && front< -28) {
      const z=front+Math.max(2.1,(middle-front)*.20)
      const span=Math.min(10.2,Math.max(3.2,(middle-front)*.55))
      const position=s*fw*.95
      c.block(id==='ak47'?'trim':'dark',[position,.04,z+span*.23],[.16,fh*.62,span],-.06,.05)
      c.block('metal',[position+s*.095,fh*.21,z+span*.25],[.055,.16,span*.81],-.06,0)
      for(let j=0;j<(id==='m4a1'?5:4);j++) {
        c.block(id==='ak47'?'dark':'trim',[position+s*.10,-fh*.14,z-span*.18+j*span*.19],
          [.055,fh*.37,.26],-.22,0)
      }
    }
    if (flourish !== 'plain' && !['m4','m4a1','ak47'].includes(id)) {
      const marks = flourish === 'ribbed' ? 5 : flourish === 'rib' ? 3 : 2
      for (let j=0;j<marks;j++) {
        const zz = -16-j*Math.min(2.3,Math.max(1.0,(-16-front)/6))
        if (zz > front + 1.9)
          c.block(flourish === 'grain' ? 'metal' : 'dark',[s*fw*.88,-.39,zz],[.22,.93,.58],-.16,.07)
      }
    }
  }
  // A sculpted ornamental lower lip against the standing art palm.
  c.form('dark', [
    [-5.5,w*.47,.45,-2.25],[-3.9,w*.52,.66,-2.85],
    [-.3,w*.54,.64,-2.65],[1.3,w*.47,.55,-2.24],
  ], .5)
  if (family === 'optic') {
    const scale = id === 'awp' ? 1.22 : id === 'scout' ? .68 : .99
    head(c, -9.5, 6.1 + (id === 'awp' ? .62 : 0), true, scale)
  } else if ((family === 'guard' && id !== 'ak47') || family === 'bull' || rear === 'crest' && id !== 'mac10') {
    const rise = id === 'famas' ? 6.0 : family === 'bull' ? 5.23 : 4.8
    c.form('trim', [
      [-20, w*.49,.42,h*.87],
      [-17.2,w*.56,.85,rise-1.3],
      [-14,w*.59,.54,rise],
      [-5,w*.57,.65,rise+.06],
      [1.6,w*.44,.65,h*.97],
    ], .61)
    if (family === 'bull') {
      c.form('dark', [[-27,w*.58,.35,h*.87],[-22,w*.66,.53,h*1.06],[-11,w*.61,.48,h*.98]],.65)
      c.form('lens',[[-8,w*.41,.24,rise+.5],[-5,w*.43,.24,rise+.5]],.63)
    }
  } else if (!shot) {
    head(c, -1.7, h+.94, false, family === 'compact' ? .76 : 1)
    c.form('dark', [[front+1,w*.26,.4,h*.58],[front+2,w*.31,.78,h*.95],[front+3.1,w*.25,.43,h*.88]],.63)
  }
  if (flourish === 'arc') {
    c.form('metal', [[middle+1,w*.48,.15,h*.87],[-13,w*.66,.17,h*.98],[-9,w*.65,.15,h*.99]],.43)
  } else if (flourish === 'ribbed' || shot && family !== 'short') {
    // Fine, contiguous sculpted contour bands soften the profile, as on a
    // worn industrial art prop; they are purely surface decoration.
    const count = family === 'heavy' ? 5 : 4
    for (let j=0;j<count;j++) {
      const q = Math.max(front+2,-29)+j*2.35
      if (q < -15)
        c.form('trim', [[q,fw*.78,.19,-fh*.81],[q+.5,fw*.89,.29,-fh*.85],[q+.95,fw*.82,.19,-fh*.77]], .66)
    }
  }
  // Cosmetic lower material inset. A detachable decorative animation
  // token is the existing arcade reload art, unrelated to gameplay state.
  const body = c.finish(id)
  for(const part of noseArtParts) body.add(part)
  let magContact: Point | undefined
  if (!shot && family !== 'bull') {
    const token = new T.Group()
    token.name = 'mag'
    token.position.set(0,-2.6,-10)
    const a = new Sculpt(p)
    let wToken = family === 'drum' ? 3.6 : family === 'compact' ? 1.57 : 1.95
    let extent = family === 'drum' ? 10.1 : family === 'compact' ? 8 : id === 'ak47' ? 11.6 : 8.9
    const sweep = id === 'ak47' ? 3.9 : family === 'compact' ? 1.9 : 1.4
    const depth=family==='drum'?1.9:1
    a.form('dark', [
      [0,wToken*.8,1.75*depth,.15],
      [1.1,wToken,2.2*depth,.12],
      [extent*.45,wToken*1.02,2.35*depth,sweep*.11],
      [extent*.78,wToken*.99,2.2*depth,sweep*.39],
      [extent,wToken*.9,1.9*depth,sweep*.64],
    ], family === 'drum' ? .64 : .43)
    a.form('metal', [
      [extent-.34,wToken*.9,1.91*depth,sweep*.60],
      [extent+.15,wToken*.98,2.15*depth,sweep*.68],
      [extent+.76,wToken*.91,1.9*depth,sweep*.72],
    ], .4)
    if (family==='drum') {
      a.form('trim', [[2.2,wToken*1.04,1.45,.05],[extent-1.1,wToken*1.04,1.45,sweep*.59]],.62)
    } else {
      a.form('trim', [[1.8,wToken*.98,1.5,.15],[extent-1.1,wToken*1.01,1.48,sweep*.49]],.52)
    }
    // Graphic plating on this existing game-animation decoration.
    for (const sign of [-1,1]) for(let j=0;j<4;j++) {
      const q=extent*(.23+j*.15)
      a.block('trim',[sign*wToken*1.025,sweep*.24,q],[.065,1.52*depth,.20],-.10,0)
    }
    const tokenShell = a.finish('decorative-token')
    // Map decorative art to the screen animation's downward direction.
    tokenShell.rotateX(Math.PI/2)
    token.add(tokenShell)
    body.add(token)
    magContact=[0,-extent*.58,sweep*.20]
  }
  const support:Point=[0,-.55,Math.max(-27.6,front+4.6)]
  const primary:Point=[0,-6.8,1.3]
  return { body, muzzle:[0,.57,nose] as Point, support, primary, magContact }
}

// Individually art-directed prop silhouettes.  All values below are arbitrary
// screen-rig coordinates; the intentionally sealed shapes are decorative game art.
type SideArt = {
  shell: number
  metal: number
  trim: number
  palm: number
  nose: number
  shoulders: Section[]
  spine: Section[]
  panel: Section[]
}
const pistols: Record<string, SideArt> = {
  usp: {
    shell: 0x30383c, metal: 0x596568, trim: 0x404b4e, palm: 0.99,
    nose: -17.8,
    shoulders: [[-17.8, 1.42, 1.07, 0.96], [-16.1, 1.76, 1.32, 1.09], [-14.7, 1.79, 1.45, 1.11], [-5.8, 1.79, 1.46, 1.08], [-4.3,1.88,1.51,1.08], [1.8, 1.8, 1.52, 1.04], [3.7, 1.47, 1.15, 0.87]],
    spine: [[-15.9, 0.8, 0.18, 2.45], [-11.4, 1.16, 0.25, 2.66], [0, 1.14, 0.19, 2.59], [2.4, 0.69, 0.14, 2.28]],
    panel: [[-14.4, 1.54, 0.43, 0.31], [-9.6, 1.84, 0.52, 0.35], [-1.6, 1.85, 0.32, 0.49], [1.9, 1.65, 0.28, 0.51]],
  },
  deagle: {
    shell: 0x454c50, metal: 0x6a7074, trim: 0x292f32, palm: 1.05,
    nose: -24,
    shoulders: [[-24, 1.79, 0.99, 0.88], [-21.8, 2.17, 1.55, 1.13], [-19.5,2.38,1.76,1.25],[-15, 2.41, 1.81, 1.3], [-9.1, 2.21, 1.64, 1.15], [-3.6, 2.04, 1.45, 1.09], [3.8, 1.41, 1.13, 0.79]],
    spine: [[-21.7, 1.0, 0.27, 2.25], [-17, 1.34, 0.26, 3.08], [-12.6, 1.24, 0.22, 3.02], [-5.1, 0.94, 0.17, 2.66]],
    panel: [[-23.2, 1.27, 0.3, 0.48], [-18.8, 2.16, 0.61, 0.77], [-13, 2.4, 0.46, 0.82], [0, 1.98, 0.35, 0.51], [2.9, 1.51, 0.19, 0.51]],
  },
  p250: {
    shell: 0x313b44, metal: 0x576873, trim: 0x202c32, palm: 0.96,
    nose: -15.7,
    shoulders: [[-15.7, 1.22, 0.86, 0.68], [-14.3, 1.49, 1.12, 0.91], [-11, 1.82, 1.51, 1.02], [-8.7,1.84,1.49,1.02], [-4.5, 1.67, 1.31, 1.06], [1.7, 1.65, 1.36, 1.03], [3.05, 1.22, 0.83, 0.72]],
    spine: [[-13.3, 0.72, 0.15, 2.27], [-10.2, 1.15, 0.25, 2.66], [-4.7, 1.05, 0.17, 2.41], [0.6, 0.72, 0.11, 2.23]],
    panel: [[-12.5, 1.63, 0.37, 0.12], [-9.5, 1.9, 0.37, 0.17], [-5.5, 1.76, 0.46, 0.26], [1.1, 1.69, 0.28, 0.36]],
  },
  dualies: {
    shell: 0x252c30, metal: 0x505c60, trim: 0x655240, palm: 0.94,
    nose: -18.6,
    shoulders: [[-18.6, 1.28, 0.85, 1], [-16.3, 1.41, 1.26, 1.12], [-12, 1.69, 1.48, 1.04], [-7.3, 1.61, 1.41, 1.05], [0, 1.53, 1.46, 1.13], [3.6, 1.26, 0.95, 0.87]],
    spine: [[-15.8, 0.7, 0.14, 2.34], [-11.9, 1, 0.18, 2.65], [-4.6, 1.02, 0.19, 2.47], [1, 0.67, 0.15, 2.39]],
    panel: [[-15.5, 1.5, 0.31, 0.27], [-12.3, 1.78, 0.38, 0.44], [-5.9, 1.72, 0.33, 0.25], [0, 1.6, 0.29, 0.46]],
  },
  revolver: {
    shell: 0x363c3d, metal: 0x6a7475, trim: 0x604e3c, palm: 1.02,
    nose: -22.4,
    shoulders: [[-22.4, 1.02, 0.85, 0.95], [-19.9, 1.20, 1.06, 0.95], [-10.3, 1.26, 1.07, 1], [-8.6, 1.68, 1.24, 0.91],[-6.3, 2.49, 1.91, 0.65], [-2.8, 2.51, 1.96, 0.66], [1.6, 1.57, 1.13, 0.88], [3.4, 1.13, 0.85, 0.71]],
    spine: [[-20.4, 0.71, 0.19, 2.03], [-13, 0.84, 0.25, 2.22], [-8.7, 0.97, 0.23, 2.51], [-2, 0.94, 0.2, 2.76]],
    panel: [[-9.2, 1.77, 0.38, 0.11], [-6.6, 2.43, 0.58, 0.42], [-2.4, 2.57, 0.61, 0.72], [1.1, 1.53, 0.35, 0.25]],
  },
}

// A continuous ergonomic sweep, modeled as art surfaces in the palm's frame.
// This is a closed contoured shape (not a working grip or any internal detail).
function sidePalm(p: Palette, width: number, warm: boolean) {
  const c = new Sculpt(p)
  const w = width
  c.form('dark', [
    [1.3, 1.5*w, 1.7, 0.35], [3.1, 1.64*w, 2.05, 0.48],
    [5.4, 1.73*w, 2.4, 0.77], [8.6, 1.76*w, 2.3, 1.4],
    [10.8, 1.64*w, 2.05, 1.94], [11.8, 1.47*w, 1.78, 2.12],
  ], 0.37)
  c.form(warm ? 'trim' : 'shell', [
    [3.9, 1.64*w, 1.62, 0.45], [5.6, 1.8*w, 1.96, 0.81],
    [8.25, 1.82*w, 1.91, 1.33], [10, 1.67*w, 1.44, 1.8],
  ], 0.43)
  c.form('dark', [[10.9, 1.67*w, 1.96, 1.97], [11.8, 1.71*w, 1.97, 2.14], [12.1, 1.51*w, 1.76, 2.16]], 0.34)
  // Subtle small textured insets, chosen for readability at phone scale.
  for (const sign of [-1, 1]) for (let i=0;i<(warm?4:5);i++) {
    c.block('dark', [sign*1.77*w, 0.76+i*0.18, 5.2+i*0.78], [0.08, 1.25, 0.19], 0.12, 0)
  }
  const result = c.finish('palm-sculpt')
  result.rotation.x = Math.PI/2
  return result
}

function handgun(id: string): HeldArtProp {
  const d = pistols[id]
  const palette: Palette = { ...neutral, shell:d.shell, metal:d.metal, trim:d.trim, dark: 0x202527 }
  const c = new Sculpt(palette)
  const z = d.nose
  // Main exterior with beveled shoulders and large rounded profile transitions.
  c.form(id==='deagle' ? 'metal' : 'shell', d.shoulders, id==='revolver' ? 0.31 : id==='dualies' ? 0.18 : 0.14)
  c.form('dark', d.panel, 0.18)
  c.form(id==='usp' || id==='dualies' ? 'dark' : 'metal', d.spine, 0.15)
  if(id==='revolver') {
    // Distinct sculptural central ornament in the revolver's fictional art.
    // This is a sealed convex display mass with no rotating or internal part.
    c.form('metal',[[-9.4,1.27,1.1,.64],[-8.3,1.65,1.54,.60],[-6.8,2.52,2.24,.53],[-4.7,2.80,2.37,.50],[-2.8,2.54,2.19,.53],[-1.2,1.62,1.23,.57]],0.56)
    c.form('dark',[[-7.7,1.88,.17,2.35],[-6.0,2.31,.26,2.6],[-3.7,2.39,.24,2.6],[-2.1,1.58,.12,1.89]],0.31)
  }
  // Distinct exterior material panels follow the sculpted profile. The
  // side graphics are broad shapes, not duplicated equipment components.
  if(id==='deagle') {
    c.form('shell',[[-21.45,1.52,0.38,1.48],[-18.4,2.25,0.65,1.67],[-15.3,2.43,0.73,1.81],[-9.2,2.31,0.52,1.78],[-5.7,1.99,0.36,1.62]],0.18)
  } else if(id==='p250') {
    c.form('trim',[[-13.65,1.52,0.38,0.78],[-11.8,1.86,0.54,0.76],[-8.3,1.92,0.36,0.92],[-6.1,1.73,0.23,1.15]],0.21)
  } else if(id==='usp') {
    c.form('trim',[[-16.1,1.44,0.42,0.57],[-13.8,1.8,0.54,0.57],[-8.1,1.86,0.48,0.67],[-5.2,1.64,0.22,0.89]],0.17)
  } else if(id==='dualies') {
    c.form('trim',[[-12.6,1.69,0.18,1.13],[-9.5,1.76,0.25,1.16],[-6.6,1.72,0.23,1.44],[-5.4,1.58,0.13,1.52]],0.18)
  }
  // Tapered underside flows toward the hand, with soft dark crescent inset.
  c.form('dark', [
    [z+2.7, 1.04, 0.44, -0.75], [z+6, 1.46, 0.93, -1.02],
    [-7.6,1.56,1.12,-1.23], [-4.5,1.5,1.33,-1.45],
    [-0.5,1.54,1.81,-2.14], [2.6,1.51,1.62,-2.34], [3.6,1.2,0.82,-1.61],
  ], 0.25)
  c.form('shell', [
    [-6.9,0.51,0.43,-1.88], [-6.3,0.61,0.86,-2.56],
    [-4.2,0.69,0.72,-3.66], [-1.1,0.78,0.57,-3.99], [1.08,0.85,0.69,-3.76],
  ], 0.30)
  // Shallow industrial-style imaginary markings. Their placement is fitted to
  // the existing sealed contour, so the detail looks painted on rather than
  // floating off the art. No mechanical component is represented here.
  const sideWidth = (pz:number) => {
    const i=d.shoulders.findIndex(x=>x[0]>=pz)
    if(i<=0) return d.shoulders[Math.max(i,0)][1]
    const a=d.shoulders[i-1], b=d.shoulders[i]
    return a[1]+(b[1]-a[1])*(pz-a[0])/(b[0]-a[0])
  }
  const broad = id==='deagle' || id==='revolver'
  for(const sign of [-1,1]) {
    // Distinct ornamental stamp rhythms, all small closed paint strips.
    const stampCount = id==='p250'?4:id==='dualies'?5:id==='deagle'?6:5
    const stampStart = id==='deagle'?-6.2:id==='revolver'?-3.8:-4.7
    for(let i=0;i<stampCount;i++) {
      const pz=stampStart+i*.57
      const x=sideWidth(pz)
      c.block('dark',[sign*(x+.021),1.25,pz],[.045,.72,.125],.08,0)
      c.block('metal',[sign*(x+.034),.86,pz+.11],[.036,.10,.079],.08,0)
    }
    if(id==='revolver') {
      // Oversized circular ornament unique to this fictional silhouette;
      // the face remains opaque, closed, and nonfunctional.
      c.tube('shell',[sign*2.67,.53,-4.95],1.80,.43,'x',24)
      c.tube('dark',[sign*2.91,.53,-4.95],1.53,.09,'x',24)
      c.tube('metal',[sign*2.97,.53,-4.95],1.22,.06,'x',22)
      c.tube('trim',[sign*3.01,.53,-4.95],.49,.04,'x',16)
      for(let j=0;j<3;j++) {
        c.block('dark',[sign*2.96,1.51,-5.7+j*.65],[.04,.16,.17],.06,0)
      }
    } else {
      const zBadge=id==='deagle'?-13.9:id==='usp'?-10.2:id==='dualies'?-9.2:-8.5
      const bx=sideWidth(zBadge)
      const labelW=id==='deagle'?3.5:2.55
      c.block('dark',[sign*(bx+.035),1.23,zBadge],[.056,.44,labelW],0,0)
      c.block('metal',[sign*(bx+.072),1.24,zBadge-labelW*.32],[.052,.22,.22],0,0)
      for(let i=0;i<4;i++) {
        c.block('trim',[sign*(bx+.076),1.22,zBadge-labelW*.14+i*.29],[.044,.18,.108],0,0)
      }
      // Two offset tonal seam bands read as a subtle sculptural finish at
      // first-person scale. They are original decorative graphic art only.
      const seamZ=id==='deagle'?-18.7:id==='usp'?-13.5:id==='dualies'?-13:-11.6
      const sx=sideWidth(seamZ)
      c.block('dark',[sign*(sx+.022),.7,seamZ],[.049,.13,id==='deagle'?2.9:1.75],-.06,0)
      c.block('metal',[sign*(sx+.028),.53,seamZ+.18],[.040,.055,id==='deagle'?2.30:1.15],-.06,0)
      if(id==='dualies') c.tube('trim',[sign*1.52,.62,-1.7],.38,.1,'x',14)
    }
  }
  // A pair of rounded decorative top crests (no functional sight geometry).
  c.form('dark', [[z+1,0.33,0.25,2.1], [z+1.85,0.47,0.48,2.24], [z+2.9,0.4,0.33,2.12]],0.18)
  c.form('dark', [[0.35,1.18,0.23,2.38], [1.4,1.3,0.43,2.49], [2.7,1.16,0.33,2.28]],0.19)
  c.block('metal',[0,2.54,2.74],[1.08,0.12,0.11],0,0.03)
  const body=c.finish(id)
  // A tiny tonal variation across the visible shell reads as darkened steel
  // and handling wear. Authored color is applied directly to the decorative
  // surface so there is no coincident layered geometry or decal z-fighting.
  body.traverse(o=>{
    if(!(o instanceof T.Mesh))return
    const colors=o.geometry.getAttribute('color'), positions=o.geometry.getAttribute('position'), normals=o.geometry.getAttribute('normal')
    if(!colors || !positions || !normals)return
    for(let i=0;i<positions.count;i++) {
      const x=positions.getX(i), y=positions.getY(i), z=positions.getZ(i)
      const a=Math.abs(normals.getX(i)), b=Math.abs(normals.getY(i)), c=Math.abs(normals.getZ(i))
      const curve=1-Math.max(a,b,c)
      const patina=.965+.035*Math.sin(z*.7+x*.9)+.025*Math.cos(y*2.1-z*.12)
      const tone=patina+curve*.13
      colors.setXYZ(i, colors.getX(i)*tone, colors.getY(i)*tone, colors.getZ(i)*tone)
    }
    colors.needsUpdate=true
  })
  body.add(sidePalm(palette,d.palm,id==='revolver'||id==='dualies'))
  const primary: Point = [0,-7,1]
  const muzzle: Point = [0,1.05,z]
  let muzzleUncovered: Point|undefined
  let magContact: Point|undefined
  if(id !== 'revolver') {
    // Entirely abstract detachable cosmetic badge; animate only its display.
    const a=new Sculpt(palette)
    a.form('dark', [[-1.6,1.38,0.5,0.0], [1.1,1.4,0.62,0.0], [3.6,1.31,0.47,0.0]], 0.43)
    a.form('metal', [[-1.65,1.29,0.14,-0.36], [1.6,1.43,0.22,-0.36], [3.66,1.28,0.12,-0.36]],0.36)
    // A longer sealed display tile makes the cosmetic reload readable.
    a.block('dark',[0,3.8,0.95],[2.65,7.7,3.2],-0.09,0.57)
    const token=a.finish('mag')
    token.position.set(0,-11.75,1.1)
    body.add(token)
    magContact=[0,3.1,0.85]
  }
  if(id==='usp') {
    const sleeve=new Sculpt({...palette,shell:0x30383a,metal:0x4c5657,dark:0x1e2528})
    // Sealed, softly tapered decorative nose extension used only by the
    // existing appearance toggle. No interior, bore or actual mechanism.
    sleeve.form('dark', [[-30.8,1.33,1.27,0.96],[-29.7,1.58,1.49,0.96],[-26,1.62,1.54,0.96],[-21.2,1.52,1.45,0.96],[-17.5,1.35,1.28,0.96]],0.72)
    sleeve.form('shell', [[-29.1,1.59,1.5,0.96],[-28.6,1.65,1.56,0.96],[-28,1.62,1.52,0.96]],0.63)
    sleeve.form('metal', [[-21,1.53,1.44,0.96],[-20.6,1.62,1.52,0.96],[-20.15,1.53,1.44,0.96]],0.66)
    body.add(sleeve.finish('sil'))
    muzzleUncovered = [...muzzle]
    muzzle[2]=-30.8
  }
  return {body,muzzle,primary,magContact,muzzleUncovered}
}

function teamBlade(id: 'knife-ct'|'knife-t'): HeldArtProp {
  const ct=id==='knife-ct'
  const p:Palette={...neutral,shell:ct?0x30383d:0x3f3c35,metal:ct?0x69757c:0x746f61,trim:ct?0x303a40:0x655440,dark:0x222729}
  const c=new Sculpt(p)
  // Rounded palm-sized display handle: smoothly changing cross-sections.
  c.form('dark', [[-6.1,1.45,1.56,0],[-4.7,1.74,1.69,0.03],[-1.2,1.59,1.84,0.07],[2.5,1.65,1.9,0.08],[4.9,1.8,1.82,0.03],[6.05,1.46,1.53,0]],0.28)
  for(let i=0;i<6;i++) {
    const z=-3.9+i*1.47
    c.form('trim',[[z-0.3,1.63,1.77,0.03],[z,1.78,1.86,0.03],[z+0.27,1.63,1.76,0.03]],0.27)
  }
  c.form('metal',[[-6.8,0.94,2.04,0.12],[-6.05,1.4,2.33,0.07],[-5.58,1.48,1.99,0.04]],0.20)
  c.form('shell',[[5.4,1.65,1.75,0.03],[6,1.9,1.81,0.02],[6.7,1.63,1.55,0.02]],0.45)
  // Fictional sealed display plate profiles. Broad arc and two-tone metallic
  // faces distinguish them in the animation without physically usable detail.
  if(ct) {
    c.form('metal', [[-23.9,0.14,0.18,1.16],[-20,0.36,1.21,0.61],[-14.6,0.56,2,0.16],[-9.3,0.69,2.17,0.04],[-6.74,0.61,1.5,0.08]],0.29)
    // Closed cosmetic graphite inlay on the display face. It stops far from
    // the outer outline and does not model a functional blade feature.
    c.form('shell',[[-20.8,.35,.08,.72],[-19.8,.405,.21,.65],[-14.6,.588,.30,.32],[-10.0,.705,.30,.20],[-8.3,.695,.13,.15]],0.19)
    for (const s of [-1,1]) c.block('dark',[s*0.61,-0.44,-10.25],[0.07,0.61,1.13],0,0.025)
  } else {
    c.form('metal', [[-25,0.14,0.16,3.05],[-21.5,0.42,0.91,1.64],[-17.4,0.65,1.71,0.69],[-12.6,0.74,2.31,0.14],[-8.9,0.72,1.9,-0.04],[-6.7,0.63,1.48,0.07]],0.3)
    c.form('shell',[[-21.9,.45,.09,1.86],[-20.7,.50,.18,1.47],[-17.4,.677,.24,.89],[-12.6,.771,.28,.45],[-9.2,.758,.10,.26]],0.24)
    c.form('trim',[[6.2,1.48,1.62,0.03],[7.1,1.75,1.7,0.02],[7.9,1.35,1.48,0.01]],0.5)
  }
  const body=c.finish(id)
  // Paint an original satin face accent directly into the render vertices.
  // Unlike overlapping thin meshes this cannot flicker at grazing angles.
  body.traverse(o=>{
    if(!(o instanceof T.Mesh)||o.material!==materials[1])return
    const color=o.geometry.getAttribute('color'), pos=o.geometry.getAttribute('position')
    for(let i=0;i<pos.count;i++) {
      const z=pos.getZ(i), y=pos.getY(i)
      if(z>=-7.5)continue
      const stripeCenter=ct ? .5 : .6+Math.max(0,(-z-16)*.16)
      const band=Math.exp(-((y-stripeCenter)*(y-stripeCenter))*1.6)
      const tone=.80+band*.22+Math.min(.15,Math.abs(y)*.055)+.045*Math.sin(z*.43+y*1.1)
      color.setXYZ(i,color.getX(i)*tone,color.getY(i)*tone,color.getZ(i)*tone)
    }
    color.needsUpdate=true
  })
  return {body,muzzle:[0,0,ct?-23.9:-25],primary:[0,0,0]}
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
export function makeHeldProp(id: string): HeldArtProp | null {
  if (id === 'knife-t' || id === 'knife-ct') return teamBlade(id)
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
