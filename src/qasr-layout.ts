// QASR PASS: shared, renderer-independent layout in world metres. North is -Z.
export const QASR_BOUNDS = Object.freeze({
  minX: -32,
  maxX: 32,
  minZ: -29,
  maxZ: 29,
})
export type QasrPoint = { x: number; y: number; z: number }
export type QasrSolid = {
  id: string
  x: number
  z: number
  w: number
  d: number
  h: number
  y?: number
  kind:
    | 'wall'
    | 'building'
    | 'cover'
    | 'terrace'
    | 'step'
    | 'well'
    | 'column'
    | 'arch'
}
export type QasrZone = {
  id: 'ct' | 't' | 'a' | 'b' | 'mid' | 'west' | 'east'
  label: string
  x: number
  z: number
  radius: number
}
export type QasrSpawn = QasrPoint & { yaw: number }
export type QasrNavNode = QasrPoint & { id: string }
export type QasrWalkway = {
  id: string
  x: number
  z: number
  w: number
  d: number
  y?: number
}
function box(
  id: string,
  kind: QasrSolid['kind'],
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  y = 0,
): QasrSolid {
  return { id, kind, x, z, w, d, h, y }
}
const solids: QasrSolid[] = [
  box('north-wall', 'wall', 0, -28.5, 64, 1, 5.2),
  box('south-wall', 'wall', 0, 28.5, 64, 1, 5.2),
  box('west-wall', 'wall', -31.5, 0, 1, 56, 5.2),
  box('east-wall', 'wall', 31.5, 0, 1, 56, 5.2),
  box('north-west-block', 'building', -11.8, -14.4, 8.4, 10.8, 5.6),
  box('north-east-block', 'building', 11.8, -14.4, 8.4, 10.8, 6.3),
  box('south-west-block', 'building', -12.2, 8.5, 9, 11, 5.2),
  box('south-east-block', 'building', 12.2, 8.5, 9, 11, 5.9),
  box('west-market-stall', 'cover', -20.4, 6.2, 2.3, 4, 1.65),
  box('east-market-stall', 'cover', 20.4, 6.2, 2.3, 4, 1.65),
  box('ct-cover-w', 'cover', -5.8, -21.5, 1.5, 1.25, 1.05),
  box('ct-cover-e', 'cover', 5.8, -21.5, 1.5, 1.25, 1.05),
  box('t-cover-w', 'cover', -6.5, 24.7, 1.6, 1.2, 1.1),
  box('t-cover-e', 'cover', 6.5, 24.7, 1.6, 1.2, 1.1),
  box('b-crate-west', 'cover', -25, -12, 1.2, 1.6, 1.1),
  box('b-crate-north', 'cover', -24, -21.5, 1.5, 1.1, 1.25),
  box('a-terrace', 'terrace', 21, -16, 8, 8, 0.72),
  box('a-stall', 'cover', 24.2, -16, 1.1, 2.2, 1.2, 0.72),
  box('a-crate', 'cover', 18, -16, 1.2, 2.2, 1.1, 0.72),
  box('mid-well', 'well', 0, 0, 2.8, 2.8, 1.1),
  box('mid-cover-w', 'cover', -5.8, 2, 1.5, 2, 1.25),
  box('mid-cover-e', 'cover', 5.8, 2, 1.5, 2, 1.25),
]
for (const side of [-1, 1]) {
  const name = side < 0 ? 'west' : 'east'
  for (const [i, z] of [-9, 5, 18].entries()) {
    solids.push(
      box(
        name + '-edge-building-' + i,
        'building',
        side * 30,
        z,
        2.1,
        5.5,
        4.1 + (i % 2) * 1.2,
      ),
    )
  }
  for (const [i, z] of [-8, -2].entries()) {
    solids.push(
      box(
        name + '-cross-column-' + i,
        'column',
        side * 15,
        z,
        0.8,
        0.8,
        3.1,
      ),
    )
  }
  solids.push(
    box(name + '-cross-arch', 'arch', side * 15, -5, 0.8, 6.8, 1, 3.1),
  )
}
// Covered market corridors on the existing outer streets; both ends stay open.
for (const side of [-1, 1]) {
  const name = side < 0 ? 'west' : 'east'
  solids.push(
    box(
      name + '-tunnel-wall-inner',
      'wall',
      side * 25.3,
      0.1,
      0.45,
      5.8,
      3,
    ),
    box(
      name + '-tunnel-wall-outer',
      'wall',
      side * 28.7,
      0.1,
      0.45,
      5.8,
      3,
    ),
    box(name + '-tunnel-roof', 'arch', side * 27, 0.1, 3.85, 5.8, 0.5, 3),
  )
}
for (const [name, z, halfWidth, height] of [
  ['ct-gate', -20, 3.2, 3.1],
  ['t-gate', 18, 3.5, 3.3],
] as const) {
  for (const side of [-1, 1]) {
    solids.push(
      box(
        name + '-column-' + (side < 0 ? 'left' : 'right'),
        'column',
        side * halfWidth,
        z,
        0.9,
        0.9,
        height,
      ),
    )
  }
  solids.push(
    box(name + '-arch', 'arch', 0, z, halfWidth * 2 + 0.9, 0.9, 1, height),
  )
}
for (const [i, x] of [-23, -19].entries()) {
  for (const [j, z] of [-18, -14].entries()) {
    solids.push(
      box(
        'b-pavilion-column-' + i + '-' + j,
        'column',
        x,
        z,
        0.55,
        0.55,
        3.1,
      ),
    )
  }
}
// Dome decoration may use the top face, but the pavilion is open underneath.
solids.push(box('b-pavilion-cap', 'arch', -21, -16, 5, 5, 0.35, 3.1))
// Two broad stair flights. Four 18 cm rises; each tread is one metre deep.
for (let i = 0; i < 4; i++) {
  solids.push(
    box('a-north-step-' + i, 'step', 21, -23.5 + i, 6, 1, 0.18 * (i + 1)),
  )
  solids.push(
    box('a-south-step-' + i, 'step', 21, -8.5 - i, 6, 1, 0.18 * (i + 1)),
  )
}
export const QASR_SOLIDS: readonly QasrSolid[] = Object.freeze(solids)
export const QASR_ZONES: readonly QasrZone[] = [
  { id: 'ct', label: 'CT', x: 0, z: -23, radius: 5.5 },
  { id: 't', label: 'T', x: 0, z: 23, radius: 5.5 },
  { id: 'a', label: 'A', x: 21, z: -16, radius: 3.2 },
  { id: 'b', label: 'B', x: -21, z: -16, radius: 3.8 },
  { id: 'mid', label: 'MID', x: 0, z: 0, radius: 5 },
  { id: 'west', label: 'WEST', x: -27, z: 0, radius: 2 },
  { id: 'east', label: 'EAST', x: 27, z: 0, radius: 2 },
]
export const QASR_WALKWAYS: readonly QasrWalkway[] = [
  { id: 'west-street', x: -27, z: 0, w: 4, d: 54 },
  { id: 'east-street', x: 27, z: 0, w: 4, d: 54 },
  { id: 'mid-spine', x: 0, z: 0, w: 10, d: 52 },
  { id: 'north-cross', x: 0, z: -24.5, w: 54, d: 4 },
  { id: 'mid-cross', x: 0, z: -5, w: 54, d: 4.2 },
  { id: 'south-cross', x: 0, z: 21, w: 54, d: 4 },
  { id: 'ct-court', x: 0, z: -23.5, w: 12, d: 7 },
  { id: 't-court', x: 0, z: 23.5, w: 12, d: 8 },
  { id: 'b-court', x: -21, z: -16, w: 9, d: 9 },
  { id: 'a-market', x: 21, z: -16, w: 8, d: 8, y: 0.72 },
]
export const QASR_SPAWNS: {
  ct: readonly QasrSpawn[]
  t: readonly QasrSpawn[]
} = {
  ct: [
    [0, -23.8],
    [-1.8, -24.6],
    [1.8, -24.6],
    [-3.6, -23.8],
    [3.6, -23.8],
  ].map(([x, z]) => ({ x, z, y: 0, yaw: Math.PI })),
  t: [
    [0, 23.8],
    [-1.8, 24.6],
    [1.8, 24.6],
    [-3.6, 23.8],
    [3.6, 23.8],
  ].map(([x, z]) => ({ x, z, y: 0, yaw: 0 })),
}
const walkable = (s: QasrSolid) =>
  s.kind === 'terrace' || s.kind === 'step'
const bottom = (s: QasrSolid) => s.y ?? 0
const top = (s: QasrSolid) => bottom(s) + s.h
const within = (value: number, center: number, size: number) =>
  Math.abs(value - center) <= size / 2 + 1e-8
export function qasrFloorAt(x: number, z: number): number {
  let y = 0
  for (const s of QASR_SOLIDS) {
    if (walkable(s) && within(x, s.x, s.w) && within(z, s.z, s.d))
      y = Math.max(y, top(s))
  }
  return y
}
export function qasrPointClear(
  x: number,
  z: number,
  y: number,
  radius = 0.36,
  height = 1.8,
): boolean {
  const b = QASR_BOUNDS
  if (
    ![x, z, y, radius, height].every(Number.isFinite) ||
    radius < 0 ||
    height <= 0 ||
    x - radius < b.minX ||
    x + radius > b.maxX ||
    z - radius < b.minZ ||
    z + radius > b.maxZ
  )
    return false
  for (const s of QASR_SOLIDS) {
    // Supporting surfaces and the next legal autostep do not block navigation.
    if (
      top(s) <= y + 1e-6 ||
      bottom(s) >= y + height ||
      (walkable(s) && bottom(s) <= y + 1e-6 && top(s) <= y + 0.25 + 1e-6)
    )
      continue
    const dx = Math.max(0, Math.abs(x - s.x) - s.w / 2)
    const dz = Math.max(0, Math.abs(z - s.z) - s.d / 2)
    if (dx * dx + dz * dz <= radius * radius) return false
  }
  return true
}
export function qasrEdgeClear(
  a: QasrPoint,
  b: QasrPoint,
  radius = 0.36,
  height = 1.8,
): boolean {
  if (
    ![a.x, a.y, a.z, b.x, b.y, b.z, radius, height].every(
      Number.isFinite,
    ) ||
    radius < 0 ||
    height <= 0
  )
    return false
  if (
    Math.abs(qasrFloorAt(a.x, a.z) - a.y) > 0.02 ||
    Math.abs(qasrFloorAt(b.x, b.z) - b.y) > 0.02
  )
    return false
  const samples = Math.max(
    1,
    Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1),
  )
  let last = a.y
  for (let i = 0; i <= samples; i++) {
    const t = i / samples,
      x = a.x + (b.x - a.x) * t,
      z = a.z + (b.z - a.z) * t,
      y = qasrFloorAt(x, z)
    if (
      Math.abs(y - last) > 0.25 + 1e-6 ||
      !qasrPointClear(x, z, y, radius, height)
    )
      return false
    last = y
  }
  return true
}
export function qasrLineClear(a: QasrPoint, b: QasrPoint): boolean {
  if (![a.x, a.y, a.z, b.x, b.y, b.z].every(Number.isFinite)) return false
  for (const s of QASR_SOLIDS) {
    // Exact segment/AABB slab intersection; overhead arch blocks only rays at its height.
    let lo = 0,
      hi = 1
    const axes = [
      [a.x, b.x - a.x, s.x - s.w / 2, s.x + s.w / 2],
      [a.y, b.y - a.y, bottom(s), top(s)],
      [a.z, b.z - a.z, s.z - s.d / 2, s.z + s.d / 2],
    ]
    for (const [start, delta, min, max] of axes) {
      if (Math.abs(delta) < 1e-9) {
        if (start < min || start > max) {
          lo = 1
          hi = 0
          break
        }
      } else {
        const t0 = (min - start) / delta,
          t1 = (max - start) / delta
        lo = Math.max(lo, Math.min(t0, t1))
        hi = Math.min(hi, Math.max(t0, t1))
        if (lo > hi) break
      }
    }
    if (lo <= hi) return false
  }
  return true
}
const node = (id: string, x: number, z: number): QasrNavNode => ({
  id,
  x,
  z,
  y: qasrFloorAt(x, z),
})
export const QASR_NAV_NODES: readonly QasrNavNode[] = [
  node('ct', 0, -23.8),
  node('ct-gate', 0, -19.6),
  node('center-north', 0, -5),
  node('mid-north', 0, -3.4),
  node('mid-nw', -3.7, -3.4),
  node('mid-west', -3.7, 0),
  node('mid-sw', -3.7, 3.4),
  node('mid-ne', 3.7, -3.4),
  node('mid-east', 3.7, 0),
  node('mid-se', 3.7, 3.4),
  node('mid-south', 0, 3.4),
  node('center-south', 0, 12.5),
  node('t-gate', 0, 16.5),
  node('t', 0, 23.8),
  node('north-west-join', -6, -24.5),
  node('b-north-entry', -21, -24.5),
  node('west-north', -27, -24.5),
  node('west-b', -27, -16),
  node('west-mid', -27, -5),
  node('west-south', -27, 8),
  node('west-south-join', -27, 21),
  node('t-west', -6, 21),
  node('b-north', -21, -21),
  node('b', -21, -16),
  node('b-south', -21, -11),
  node('b-cross', -21, -5),
  node('west-arch', -15, -5),
  node('north-east-join', 6, -25),
  node('a-north-entry', 21, -25),
  node('east-north', 27, -25),
  node('east-a', 27, -16),
  node('east-mid', 27, -5),
  node('east-south', 27, 8),
  node('east-south-join', 27, 21),
  node('t-east', 6, 21),
  node('a-north-step', 21, -21.5),
  node('a', 21, -16),
  node('a-south-step', 21, -10.5),
  node('a-south-base', 21, -7),
  node('a-cross', 21, -5),
  node('east-arch', 15, -5),
]
function chain(...ids: string[]): [string, string][] {
  return ids.slice(1).map((id, i) => [ids[i], id])
}
export const QASR_NAV_EDGES: readonly [string, string][] = [
  ...chain(
    'ct',
    'ct-gate',
    'center-north',
    'mid-north',
    'mid-nw',
    'mid-west',
    'mid-sw',
    'mid-south',
    'center-south',
    't-gate',
    't',
  ),
  ...chain('mid-north', 'mid-ne', 'mid-east', 'mid-se', 'mid-south'),
  ...chain(
    'ct',
    'north-west-join',
    'b-north-entry',
    'west-north',
    'west-b',
    'west-mid',
    'west-south',
    'west-south-join',
    't-west',
    't',
  ),
  ...chain(
    'b-north-entry',
    'b-north',
    'b',
    'b-south',
    'b-cross',
    'west-mid',
  ),
  ...chain('west-b', 'b'),
  ...chain(
    'b-cross',
    'west-arch',
    'center-north',
    'east-arch',
    'a-cross',
    'east-mid',
  ),
  ...chain(
    'ct',
    'north-east-join',
    'a-north-entry',
    'east-north',
    'east-a',
    'east-mid',
    'east-south',
    'east-south-join',
    't-east',
    't',
  ),
  ...chain(
    'a-north-entry',
    'a-north-step',
    'a',
    'a-south-step',
    'a-south-base',
    'a-cross',
  ),
]
