/**
 * Countertops art-only, original arcade props.
 *
 * The silhouettes are sealed decorative shells with fictional paint/markings.
 * No functional components, mechanisms or real equipment geometry are modeled.
 * Mesh sizes are purely for the existing animation rig and virtual world bounds.
 */
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type ArenaPropKind =
  | 'flash'
  | 'fake-flash'
  | 'he'
  | 'smoke'
  | 'molotov'
  | 'incendiary'
  | 'objective'
type Variant = Exclude<ArenaPropKind, 'fake-flash'>
type P = readonly [number, number, number]
type Surface = 'charcoal' | 'edge' | 'matte' | 'paint' | 'badge'
type Profile = readonly (readonly [number, number])[]
type Theme = { base: number; ink: number; stripe: number; title: string }

const themes: Record<Variant, Theme> = {
  flash: { base: 0x4c565a, ink: 0xb9c0b9, stripe: 0x8c979b, title: 'LUX' },
  he: { base: 0x464e3c, ink: 0xc3c6a9, stripe: 0x8d896b, title: 'HE' },
  smoke: { base: 0x555d5d, ink: 0xc4c7b9, stripe: 0x84959d, title: 'SMK' },
  molotov: { base: 0x604c31, ink: 0xe0c993, stripe: 0x9b8055, title: 'EMBER' },
  incendiary: { base: 0x725244, ink: 0xdbc0aa, stripe: 0xa57d63, title: 'IGN' },
  objective: { base: 0x343b3c, ink: 0xc5c2a8, stripe: 0xa89058, title: 'QASR' },
}

// A few glyphs for invented game labels, not technical equipment markings.
const glyphs: Record<string, string[]> = {
  A: ['010', '101', '111', '101', '101'],
  B: ['110', '101', '110', '101', '110'],
  E: ['111', '100', '110', '100', '111'],
  G: ['111', '100', '101', '101', '111'],
  H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  K: ['101', '101', '110', '101', '101'],
  L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '111', '101', '101'],
  N: ['101', '111', '111', '111', '101'],
  Q: ['111', '101', '101', '111', '001'],
  R: ['110', '101', '110', '101', '101'],
  S: ['111', '100', '111', '001', '111'],
  U: ['101', '101', '101', '101', '111'],
  X: ['101', '101', '010', '101', '101'],
}
const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x)))
const textureSize = 128
function inkMap(theme: Theme, plate = false) {
  const size = textureSize,
    data = new Uint8Array(size * size * 4),
    base = rgb(theme.base)
  let seed = 839281
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const at = (y * size + x) * 4
      const n = noise()
      // Low-contrast dust, stable brushing and tiny irregular wear on paint.
      const soft =
        Math.sin(x * 0.17 + Math.sin(y * 0.08) * 3) * 1.8 +
        Math.cos(y * 0.14) * 2.1
      const grit = (n - 0.5) * 8 + soft
      const scuff = n < 0.014 ? 12 + noise() * 15 : 0
      for (let i = 0; i < 3; i++) data[at + i] = byte(base[i] + grit + scuff)
      data[at + 3] = 255
    }
  function mark(
    x0: number,
    y0: number,
    w: number,
    h: number,
    tint: number,
    opacity = 1,
  ) {
    const c = rgb(tint)
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        if (y < 0 || y >= size) continue
        const u = ((x % size) + size) % size,
          at = (y * size + u) * 4
        const r = noise(),
          a = opacity * (r < 0.08 ? 0.38 : 0.93 + 0.07 * r)
        for (let i = 0; i < 3; i++)
          data[at + i] = byte(data[at + i] * (1 - a) + c[i] * a)
      }
  }
  function label(
    name: string,
    cx: number,
    baseline: number,
    pixel: number,
    color: number,
    opacity: number,
  ) {
    const x0 = cx - Math.floor((name.length * 4 * pixel - pixel) / 2)
    for (let i = 0; i < name.length; i++) {
      const rows = glyphs[name[i]]
      if (!rows) continue
      rows.forEach((row, j) =>
        [...row].forEach((value, k) => {
          if (value === '1')
            mark(
              x0 + (i * 4 + k) * pixel,
              baseline + (4 - j) * pixel,
              pixel,
              pixel,
              color,
              opacity,
            )
        }),
      )
    }
  }
  if (plate) {
    // Fictional objective face atlas: only static screen art and painted key glyphs.
    // The top rectangle is a game-status graphic, not an actual equipment display.
    mark(0, 70, 128, 58, 0x171f1e, 1)
    mark(4, 73, 120, 1, 0x9ca888, 0.55)
    mark(4, 124, 120, 1, 0x9ca888, 0.65)
    label('QASR', 64, 101, 3, 0xffc674, 0.96)
    for (let i = 0; i < 8; i++)
      mark(14 + i * 13, 82, 9, 6, 0xe7a857, i < 6 ? 0.9 : 0.23)
    mark(14, 77, 100, 1, 0xd5a054, 0.5)
    // An atlas of visually recognizable, entirely decorative keypad symbols.
    const symbols = [
      ['010', '110', '010', '010', '111'],
      ['110', '001', '010', '100', '111'],
      ['110', '001', '010', '001', '110'],
      ['101', '101', '111', '001', '001'],
      ['111', '100', '110', '001', '110'],
      ['011', '100', '111', '101', '111'],
      ['111', '001', '010', '010', '010'],
      ['111', '101', '111', '101', '111'],
      ['111', '101', '111', '001', '110'],
      ['000', '010', '111', '010', '000'],
      ['111', '101', '101', '101', '111'],
      ['000', '101', '010', '101', '000'],
    ]
    for (let i = 0; i < symbols.length; i++) {
      const left = (i % 3) * 16,
        baseY = Math.floor(i / 3) * 16
      mark(left, baseY, 16, 16, 0x444740, 1)
      symbols[i].forEach((row, j) =>
        [...row].forEach((value, k) => {
          if (value === '1')
            mark(
              left + 5 + k * 2,
              baseY + 3 + (4 - j) * 2,
              2,
              2,
              0xd0ceac,
              0.92,
            )
        }),
      )
    }
  } else {
    // Worn graphic bands and the same readable fictional mark on opposite sides.
    mark(0, 23, size, 3, theme.stripe, 0.8)
    mark(0, 31, size, 1, theme.ink, 0.36)
    mark(0, 98, size, 2, theme.stripe, 0.45)
    for (const mid of [0, size / 2]) {
      mark(mid - 23, 45, 46, 34, 0x151c1c, 0.29)
      label(theme.title, mid, 60, 2, theme.ink, 0.88)
      label('QASR', mid, 50, 1, theme.ink, 0.53)
      for (let j = 0; j < 4; j++)
        mark(mid - 13 + j * 8, 42, 4, 1, theme.stripe, 0.65)
    }
  }
  const map = new T.DataTexture(data, size, size, T.RGBAFormat)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 2
  map.needsUpdate = true
  return map
}
const shared = {
  charcoal: new T.MeshStandardMaterial({
    color: 0x303536,
    roughness: 0.79,
    metalness: 0.18,
  }),
  edge: new T.MeshStandardMaterial({
    color: 0x686f6f,
    roughness: 0.46,
    metalness: 0.55,
  }),
  matte: new T.MeshStandardMaterial({
    color: 0x393c38,
    roughness: 0.9,
    metalness: 0.04,
  }),
}
function paintMat(theme: Theme) {
  return new T.MeshStandardMaterial({
    map: inkMap(theme),
    roughness: 0.62,
    metalness: 0.3,
  })
}
// Keep each visual template at <=5 draw calls: group identical surfaces.
class ArtShell {
  private bins = new Map<Surface, T.BufferGeometry[]>()
  constructor(private variant: Variant) {}
  add(
    surface: Surface,
    geometry: T.BufferGeometry,
    at: P = [0, 0, 0],
    rotation: P = [0, 0, 0],
  ) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    if (g !== geometry) geometry.dispose()
    g.rotateX(rotation[0])
    g.rotateY(rotation[1])
    g.rotateZ(rotation[2])
    g.translate(...at)
    // Rounded lathe normals intentionally retained for smooth real-time shading.
    const surfaces = this.bins.get(surface) ?? []
    surfaces.push(g)
    this.bins.set(surface, surfaces)
  }
  lathe(surface: Surface, profile: Profile, at: P = [0, 0, 0]) {
    const geometry = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      24,
    )
    // Even vertical paint coordinates, independent of decorative bevel spacing.
    const bottom = profile[0][1],
      top = profile[profile.length - 1][1]
    if (top > bottom) {
      const ps = geometry.getAttribute('position'),
        uv = geometry.getAttribute('uv')
      for (let i = 0; i < ps.count; i++)
        uv.setY(i, (ps.getY(i) - bottom) / (top - bottom))
    }
    this.add(surface, geometry, at)
  }
  shell(
    surface: Surface,
    size: P,
    at: P,
    bevel: number,
    rot: P = [0, 0, 0],
    segments = 2,
  ) {
    this.add(surface, new RoundedBoxGeometry(...size, segments, bevel), at, rot)
  }
  /** Decorative ink on the game face, remapped into one atlas batch. */
  decal(
    size: readonly [number, number],
    at: P,
    atlas: readonly [number, number, number, number],
  ) {
    const g = new T.PlaneGeometry(...size),
      uv = g.getAttribute('uv')
    const [u, v, w, h] = atlas
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, u + w * uv.getX(i), v + h * uv.getY(i))
    this.add('badge', g, at, [-Math.PI / 2, 0, 0])
  }
  finish() {
    const out = new T.Group()
    out.name = 'arena-' + this.variant
    for (const [surface, parts] of this.bins) {
      // Geometry constructors expose compatible position/normal/UV attributes.
      const geo = mergeGeometries(parts, false)
      if (!geo) throw new Error('incompatible original game art geometry')
      parts.forEach((g) => g.dispose())
      const mat =
        surface === 'paint'
          ? paintMat(themes[this.variant])
          : surface === 'badge'
            ? new T.MeshStandardMaterial({
                map: inkMap({ ...themes[this.variant], base: 0x272d2c }, true),
                roughness: 0.5,
                metalness: 0.22,
              })
            : shared[surface]
      const mesh = new T.Mesh(geo, mat)
      mesh.name = 'arena-' + surface
      out.add(mesh)
    }
    return out
  }
}
// Shapes below are decorative videogame meshes in the established virtual hand rig.
function utilityArt(v: Exclude<Variant, 'objective'>) {
  const a = new ArtShell(v)
  const profiles: Record<Exclude<Variant, 'objective'>, Profile> = {
    flash: [
      [0, -0.116],
      [0.059, -0.116],
      [0.073, -0.107],
      [0.077, -0.093],
      [0.077, 0.091],
      [0.071, 0.106],
      [0.06, 0.115],
      [0, 0.115],
    ],
    he: [
      [0, -0.116],
      [0.046, -0.114],
      [0.071, -0.1],
      [0.093, -0.072],
      [0.107, -0.038],
      [0.111, 0],
      [0.106, 0.037],
      [0.09, 0.07],
      [0.065, 0.096],
      [0.045, 0.111],
      [0, 0.119],
    ],
    smoke: [
      [0, -0.111],
      [0.066, -0.111],
      [0.079, -0.102],
      [0.084, -0.086],
      [0.084, 0.086],
      [0.079, 0.101],
      [0.066, 0.112],
      [0, 0.112],
    ],
    molotov: [
      [0, -0.141],
      [0.055, -0.141],
      [0.071, -0.132],
      [0.076, -0.114],
      [0.079, 0.014],
      [0.074, 0.039],
      [0.06, 0.068],
      [0.035, 0.09],
      [0.033, 0.135],
      [0, 0.137],
    ],
    incendiary: [
      [0, -0.111],
      [0.061, -0.111],
      [0.074, -0.103],
      [0.078, -0.084],
      [0.078, 0.075],
      [0.07, 0.098],
      [0.05, 0.112],
      [0, 0.112],
    ],
  }
  a.lathe('paint', profiles[v])
  if (v === 'he') {
    // Smooth cap-like decorative closure and subtle top highlight.
    a.lathe('charcoal', [
      [0, 0.106],
      [0.041, 0.106],
      [0.048, 0.114],
      [0.046, 0.129],
      [0.035, 0.14],
      [0, 0.14],
    ])
    a.lathe('edge', [
      [0.047, 0.118],
      [0.05, 0.12],
      [0.048, 0.124],
      [0.046, 0.124],
    ])
  } else if (v === 'molotov') {
    // Entire upper surface is closed; no wick, internal structure or function.
    a.lathe('charcoal', [
      [0, 0.102],
      [0.036, 0.102],
      [0.04, 0.111],
      [0.04, 0.173],
      [0.038, 0.184],
      [0.026, 0.191],
      [0, 0.191],
    ])
    a.lathe('edge', [
      [0.04, 0.144],
      [0.043, 0.147],
      [0.043, 0.156],
      [0.04, 0.16],
    ])
  } else {
    const r = v === 'smoke' ? 0.084 : v === 'incendiary' ? 0.077 : 0.076
    // Pure surface-end protection and two narrow decorative edge highlights.
    a.lathe('charcoal', [
      [0, 0.095],
      [r * 0.89, 0.095],
      [r * 0.95, 0.106],
      [r * 0.94, 0.128],
      [r * 0.78, 0.14],
      [0, 0.14],
    ])
    a.lathe('matte', [
      [0, -0.117],
      [r * 0.9, -0.117],
      [r, -0.107],
      [r, -0.094],
      [r * 0.97, -0.09],
      [0, -0.09],
    ])
    a.lathe('edge', [
      [r * 0.99, -0.093],
      [r * 1.012, -0.09],
      [r * 1.012, -0.086],
      [r, -0.084],
    ])
    a.lathe('edge', [
      [r * 0.97, 0.087],
      [r * 1.009, 0.09],
      [r * 1.009, 0.094],
      [r * 0.96, 0.097],
    ])
  }
  return a.finish()
}
function objectiveArt() {
  const o = new ArtShell('objective')
  // An original slim, sealed arcade relay. All face details are decorative art;
  // the existing virtual objective timer is entirely separate from this model.
  // Lower edge and width stay aligned with the planted pose and both hand grips.
  o.shell('matte', [0.457, 0.038, 0.337], [0, -0.099, 0], 0.014, [0, 0, 0], 1)
  o.shell('paint', [0.485, 0.135, 0.355], [0, -0.047, 0], 0.018)
  o.shell('charcoal', [0.442, 0.027, 0.328], [0, 0.023, 0], 0.012, [0, 0, 0], 1)

  // Inset graphic face, dark surround and a small amber game-status display.
  o.shell('matte', [0.267, 0.028, 0.296], [0, 0.034, 0], 0.012, [0, 0, 0], 1)
  o.shell(
    'edge',
    [0.238, 0.012, 0.102],
    [0, 0.053, -0.085],
    0.004,
    [0, 0, 0],
    1,
  )
  o.shell(
    'charcoal',
    [0.223, 0.01, 0.088],
    [0, 0.06, -0.085],
    0.004,
    [0, 0, 0],
    1,
  )
  o.decal([0.216, 0.081], [0, 0.0651, -0.085], [0, 70 / 128, 1, 58 / 128])

  // Visual key grid in the same original, noninteractive face: no electronics.
  // One material batch each for all rounded key art and all painted glyphs.
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 3; col++) {
      const x = (col - 1) * 0.063,
        z = -0.014 + row * 0.037
      o.shell('edge', [0.05, 0.013, 0.028], [x, 0.0535, z], 0.005, [0, 0, 0], 1)
      o.decal(
        [0.039, 0.019],
        [x, 0.0601, z],
        [(col * 16 + 0.5) / 128, (row * 16 + 0.5) / 128, 15 / 128, 15 / 128],
      )
    }

  // Subtle rugged graphics and side pads, not an internal mechanism or assembly.
  for (const sign of [-1, 1]) {
    o.shell(
      'matte',
      [0.056, 0.023, 0.276],
      [sign * 0.187, 0.027, 0],
      0.008,
      [0, 0, 0],
      1,
    )
    for (const z of [-0.096, -0.034, 0.028, 0.09])
      o.shell(
        'charcoal',
        [0.042, 0.009, 0.012],
        [sign * 0.187, 0.044, z],
        0.004,
        [0, 0, 0],
        1,
      )
    o.shell(
      'charcoal',
      [0.057, 0.048, 0.077],
      [sign * 0.209, -0.05, -0.13],
      0.013,
      [0, 0, 0],
      1,
    )
    o.shell(
      'charcoal',
      [0.057, 0.048, 0.077],
      [sign * 0.209, -0.05, 0.13],
      0.013,
      [0, 0, 0],
      1,
    )
  }
  return o.finish()
}
const templates = new Map<Variant, T.Group>()
/** Clones own all transforms. The real and fake flash use the exact same art. */
export function makeArenaProp(kind: ArenaPropKind): T.Group {
  const v: Variant = kind === 'fake-flash' ? 'flash' : kind
  let template = templates.get(v)
  if (!template) {
    template = v === 'objective' ? objectiveArt() : utilityArt(v)
    templates.set(v, template)
  }
  return template.clone(true)
}
