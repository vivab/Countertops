// QASR PASS: shared, renderer-independent layout in world metres. North is -Z.
export const QASR_BOUNDS = Object.freeze({
  minX: -36,
  maxX: 35,
  minZ: -35,
  maxZ: 35,
});
export type QasrPoint = { x: number; y: number; z: number };
export type QasrSolid = {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  y?: number;
  kind:
    | "wall"
    | "building"
    | "cover"
    | "terrace"
    | "step"
    | "well"
    | "column"
    | "arch";
};
export type QasrZone = {
  id: "ct" | "t" | "a" | "b" | "mid" | "west" | "east";
  label: string;
  x: number;
  z: number;
  radius: number;
};
export type QasrSpawn = QasrPoint & { yaw: number };
export type QasrNavNode = QasrPoint & { id: string };
export type QasrWalkway = {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  y?: number;
};
function box(
  id: string,
  kind: QasrSolid["kind"],
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  y = 0,
): QasrSolid {
  return { id, kind, x, z, w, d, h, y };
}
// QASR PASS, working title. The original street plan follows an irregular
// ridge with a dye works to the west and a raised customs court to the east.
export const QASR_OUTLINE: readonly { x: number; z: number }[] = [
  [-8, -34],
  [9, -34],
  [9, -30],
  [23, -30],
  [23, -27],
  [31, -27],
  [31, -22],
  [34, -22],
  [34, -10],
  [30, -10],
  [30, 1],
  [27, 1],
  [27, 14],
  [21, 14],
  [21, 22],
  [12, 22],
  [12, 27],
  [4, 27],
  [4, 34],
  [-12, 34],
  [-12, 30],
  [-20, 30],
  [-20, 23],
  [-29, 23],
  [-29, 16],
  [-34, 16],
  [-34, 5],
  [-31, 5],
  [-31, -8],
  [-35, -8],
  [-35, -19],
  [-30, -19],
  [-30, -25],
  [-20, -25],
  [-20, -29],
  [-8, -29],
].map(([x, z]) => ({ x, z }));
const solids: QasrSolid[] = [];
function add(
  id: string,
  kind: QasrSolid["kind"],
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  y = 0,
) {
  solids.push(box(id, kind, x, z, w, d, h, y));
}
// One joined ring of collision walls, not a rectangular play box.
// Taller outer wards create a varied skyline without exposing the void.
for (let i = 0; i < QASR_OUTLINE.length; i++) {
  const a = QASR_OUTLINE[i],
    b = QASR_OUTLINE[(i + 1) % QASR_OUTLINE.length];
  add(
    "ridge-" + i,
    "wall",
    (a.x + b.x) / 2,
    (a.z + b.z) / 2,
    Math.abs(b.x - a.x) + 0.62,
    Math.abs(b.z - a.z) + 0.62,
    4.7 + (i % 5) * 0.43,
  );
}
export const QASR_ZONES: readonly QasrZone[] = [
  { id: "ct", label: "CT", x: 1, z: -28, radius: 5.5 },
  { id: "t", label: "T", x: -2, z: 26.4, radius: 5.6 },
  { id: "a", label: "A", x: 21, z: -16, radius: 3.3 },
  { id: "b", label: "B", x: -21, z: -13, radius: 3.7 },
  { id: "mid", label: "MID", x: 0, z: -2.8, radius: 4.2 },
  { id: "west", label: "КРАСИЛЬНЯ", x: -27, z: 8, radius: 2.5 },
  { id: "east", label: "АРКАДА", x: 17.2, z: 5.2, radius: 2.4 },
];
export const QASR_SPAWNS: {
  ct: readonly QasrSpawn[];
  t: readonly QasrSpawn[];
} = {
  ct: [
    [1, -28],
    [-1.4, -29.3],
    [3.3, -29.4],
    [-3.1, -28],
    [5.3, -28],
  ].map(([x, z]) => ({ x, z, y: 0, yaw: Math.PI })),
  t: [
    [-2, 26.4],
    [-3.9, 28.2],
    [-0.1, 28.2],
    [-5.7, 26.9],
    [1.8, 26.8],
  ].map(([x, z]) => ({ x, z, y: 0, yaw: 0 })),
};
// Occupied city blocks are not mirrored. A winding approach to each open
// space breaks spawn-to-spawn visibility. Cross streets connect all districts.
for (const [id, x, z, w, d, h] of [
  ["clockhouse", -8.8, -14.5, 7.1, 10.8, 6.6],
  ["customs-office", 10.7, -16.2, 8.2, 9.5, 6.1],
  ["blue-kiln", -15.7, -16.4, 4.6, 6.9, 5],
  ["north-watch", -3.7, -21.5, 3.8, 4, 5.5],
  ["east-dovecote", 26.5, -21.9, 4.9, 5.3, 6.8],
  ["indigo-lofts", -19.5, 8.4, 4.0, 9.3, 5.4],
  ["saffron-house", 7.1, 9.0, 6.4, 8.4, 6.0],
  ["dyers-yard", -12.1, 17.4, 5.9, 6.1, 5.1],
  ["travellers-lodge", 2.4, 18.1, 3.8, 6.1, 4.9],
  ["bathers-annex", -11.8, -0.6, 5.5, 2.4, 4.4],
  ["courier-warehouse", 11.9, -4.8, 5.2, 5.6, 4.9],
  ["soap-boilers", -18.7, 0.2, 5.5, 2.9, 4.5],
  ["western-silo", -27.8, -15.0, 3.7, 3.5, 6.1],
  ["southern-inn", -12.7, 25.9, 3, 3.7, 4.4],
  ["date-house", 12.8, 14.4, 4.0, 4.2, 4.7],
  ["gatehouse-east", 9.4, -26.8, 2.8, 6.1, 5.1],
  ["potters-house", -4.1, 8.6, 3.2, 3.4, 4.4],
  ["dune-store", 25.3, -8.1, 2.6, 4.9, 4.7],
] as const)
  add(id, "building", x, z, w, d, h);
function wall(
  id: string,
  x: number,
  z: number,
  w: number,
  d: number,
  h = 3.45,
) {
  add(id, "wall", x, z, w, d, h);
}
// The west dye hall and east arcade have real open doors and side entrances;
// roofs are overhead colliders, never solid 'buildings' hiding a fake door.
wall("indigo-west-wall", -30.5, 8, 0.45, 11.4);
wall("indigo-east-front", -24, 4.0, 0.45, 3.4);
wall("indigo-east-rear", -24, 11.8, 0.45, 3.8);
wall("indigo-south-jamb", -29.7, 13.55, 1.8, 0.42);
wall("indigo-north-jamb", -24.65, 2.5, 1.7, 0.42);
add("indigo-gallery-roof", "arch", -27.25, 8, 7.0, 11.7, 0.37, 3.5);
wall("arcade-west-north", 14.3, 1.55, 0.42, 4.3, 4.1);
wall("arcade-west-south", 14.3, 9.3, 0.42, 3.0, 4.1);
wall("arcade-east-north", 20.2, 1.05, 0.42, 3.4, 4.1);
wall("arcade-east-south", 20.2, 9.35, 0.42, 3.5, 4.1);
wall("bathhouse-north", -11.8, -7.4, 5.6, 0.4, 3.55);
add("bathhouse-vault", "arch", -11.8, -4.65, 5.9, 5.7, 0.42, 3.58);
add("amber-gallery-roof", "arch", 17.25, 5.1, 6.3, 11.8, 0.45, 4.12);
add("indigo-stall", "cover", -29, 5.6, 1.25, 2.2, 1.1);
add("brass-stall", "cover", 15.3, 7.2, 1.15, 2.1, 1.12);
for (const [id, x, z, w, d, h] of [
  ["t-court-kiosk", 1.4, 31.0, 1.9, 1.2, 1.55],
  ["ct-cover-w", -4.9, -30.8, 1.8, 1.4, 1.0],
  ["t-cover-e", -9.4, 32.1, 1.6, 1.4, 0.95],
  ["south-screens", -4.2, 18.7, 1.7, 2.3, 1.23],
  ["east-seat", 22.4, 10.5, 2.1, 1.3, 1.1],
  ["west-crate", -22, 17.4, 2, 1.6, 1.23],
  ["cistern-planter", -3.4, -0.8, 1.15, 1.2, 1.35],
  ["mid-spice-stall", 4.8, 1.8, 1.4, 2.7, 1.52],
  ["amber-crates", 18, -16, 1.2, 2.2, 1.1],
  ["indigo-vats", -23.9, -15.5, 1.7, 1.7, 1.4],
  ["b-pallet", -18.2, -11.2, 1.8, 1.2, 1.0],
  ["b-bench", -24, -10.7, 1.6, 0.9, 1.1],
  ["spindle-box", -6.2, -5.7, 1.3, 1.3, 1.4],
  ["east-jars", 27.6, -14, 1.35, 1.7, 1.36],
] as const)
  add(id, "cover", x, z, w, d, h, id === "amber-crates" ? 0.72 : 0);
add("cistern-well", "well", 0, 0, 2.35, 2.35, 1.23);
// A solid southern bazaar partition interrupts the distant opening between
// team plazas. Both ends are walkable, so the route through MID bends instead
// of turning into a long exposed straight line.
wall("souk-mosaic-wall", -1.42, 13.5, 3.7, 0.48, 2.75);
wall("indigo-screen", -16.6, -7.7, 4.1, 0.4, 1.8);
wall("blue-yard-fence", -21.1, -3.7, 2.8, 0.34, 1.33);
wall("spice-fence", 22.5, -1.0, 2.85, 0.35, 1.42);
wall("terrace-fence", 24.8, -16.6, 0.34, 3.3, 1.32);
wall("t-court-fence", -10.2, 23.2, 3.3, 0.33, 1.4);
// A: higher court with two independent stair flights and cover around the rim.
add("amber-terrace", "terrace", 21, -16, 8, 8, 0.72);
for (let i = 0; i < 4; i++) {
  add("amber-north-step-" + i, "step", 21, -23.5 + i, 6, 1, 0.18 * (i + 1));
  add("amber-south-step-" + i, "step", 21, -8.5 - i, 6, 1, 0.18 * (i + 1));
}
// B: an open colonnaded court and a small roofed loggia at its west entrance.
for (const [k, [x, z]] of [
  [-25.2, -18.7],
  [-22.3, -18.7],
  [-25.2, -15.8],
  [-22.3, -15.8],
].entries())
  add("b-loggia-post-" + k, "column", x, z, 0.44, 0.44, 3.25);
add("b-pavilion-cap", "arch", -23.75, -17.25, 3.5, 3.5, 0.4, 3.25);
function gate(
  id: string,
  x: number,
  z: number,
  width: number,
  alongX: boolean,
  h = 3.55,
) {
  for (const s of [-1, 1])
    add(
      id + "-post-" + s,
      "column",
      x + (alongX ? (s * width) / 2 : 0),
      z + (alongX ? 0 : (s * width) / 2),
      0.6,
      0.6,
      h,
    );
  add(
    id + "-gate",
    "arch",
    x,
    z,
    alongX ? width + 0.64 : 0.64,
    alongX ? 0.64 : width + 0.64,
    0.7,
    h,
  );
}
gate("ct-portal", 1, -24.4, 4.2, true);
gate("t-portal", -6, 24.4, 4.7, true);
gate("kiln-portal", -15.7, -4.8, 3.1, false);
gate("amber-portal", 17.3, -0.6, 4.6, true, 4.1);
// Both balconies are optional; the main entrances never need a teammate.
// A long staircase reaches the west balcony from the yard; a partner at the
// marked street edge gives a quicker route over the 2.0-unit cut-through.
export const QASR_BOOSTS = [
  {
    id: "dyers-balcony",
    x: -10,
    z: 4.7,
    radius: 1.55,
    top: 2.0,
    approach: { x: -10, z: 4.7 },
    landing: { x: -12.25, z: 4.7 },
  },
  {
    id: "courier-balcony",
    x: 6.7,
    z: -3.2,
    radius: 1.55,
    top: 2.0,
    approach: { x: 6.7, z: -3.2 },
    landing: { x: 6.7, z: -5.5 },
  },
] as const;
add("dyers-balcony", "terrace", -12.25, 4.7, 2.9, 7.6, 2);
add("courier-balcony", "terrace", 6.7, -6.1, 3.2, 3.2, 2);
for (let i = 0; i < 10; i++) {
  add(
    "dyers-riser-" + i,
    "step",
    -12.25,
    12.3 - i * 0.4,
    2.85,
    0.4,
    0.2 * (i + 1),
  );
  add(
    "courier-riser-" + i,
    "step",
    1.3 + i * 0.4,
    -6.1,
    0.4,
    3.1,
    0.2 * (i + 1),
  );
}
export function qasrCanBoost(p: QasrPoint, ally: QasrPoint): boolean {
  return (
    Math.abs(p.y - ally.y) < 0.45 &&
    Math.abs(p.y - qasrFloorAt(p.x, p.z)) < 0.4 &&
    Math.hypot(p.x - ally.x, p.z - ally.z) <= 1.85 &&
    QASR_BOOSTS.some(
      (b) =>
        Math.hypot(p.x - b.x, p.z - b.z) <= b.radius &&
        Math.hypot(ally.x - b.x, ally.z - b.z) <= 2.0,
    )
  );
}
export const QASR_SOLIDS: readonly QasrSolid[] = Object.freeze(solids);
export const QASR_WALKWAYS: readonly QasrWalkway[] = [
  { id: "ct-yard", x: 1, z: -28, w: 12, d: 6 },
  { id: "t-court", x: -6, z: 29, w: 11, d: 7 },
  { id: "indigo-court", x: -21, z: -13, w: 9.6, d: 8 },
  { id: "amber-terrace", x: 21, z: -16, w: 8, d: 8, y: 0.72 },
  { id: "dyeworks-floor", x: -27.25, z: 8, w: 6.6, d: 11.4 },
  { id: "amber-gallery", x: 17.25, z: 5.1, w: 6, d: 11.4 },
  { id: "cistern", x: 0, z: 0, w: 8.1, d: 8.6 },
  { id: "clock-cross", x: -6, z: -5.0, w: 12, d: 3 },
  { id: "west-cross", x: -17, z: -5, w: 10, d: 2.9 },
  { id: "mail-court", x: 10, z: -1, w: 11, d: 3 },
  { id: "souk", x: -18, z: 20, w: 14, d: 3 },
  { id: "customs-street", x: 20, z: -25.1, w: 12, d: 3 },
  { id: "dyers-platform", x: -12.25, z: 4.7, w: 2.9, d: 7.6, y: 2 },
  { id: "courier-platform", x: 6.7, z: -6.1, w: 3.2, d: 3.2, y: 2 },
];
const walkable = (s: QasrSolid) => s.kind === "terrace" || s.kind === "step";
const bottom = (s: QasrSolid) => s.y ?? 0;
const top = (s: QasrSolid) => bottom(s) + s.h;
const within = (value: number, center: number, size: number) =>
  Math.abs(value - center) <= size / 2 + 1e-8;
// Spatial lookup avoids scanning every ward wall on each bot simulation tick.
const gridSize = 6,
  grid = new Map<number, QasrSolid[]>(),
  floorGrid = new Map<number, QasrSolid[]>();
const key = (x: number, z: number) =>
  (Math.floor(x / gridSize) + 128) * 512 + Math.floor(z / gridSize) + 128;
for (const s of QASR_SOLIDS) {
  for (
    let nx = Math.floor((s.x - s.w / 2 - 1.6) / gridSize);
    nx <= Math.floor((s.x + s.w / 2 + 1.6) / gridSize);
    nx++
  )
    for (
      let nz = Math.floor((s.z - s.d / 2 - 1.6) / gridSize);
      nz <= Math.floor((s.z + s.d / 2 + 1.6) / gridSize);
      nz++
    ) {
      const k = (nx + 128) * 512 + nz + 128;
      const into = (m: Map<number, QasrSolid[]>) => {
        let b = m.get(k);
        if (!b) m.set(k, (b = []));
        b.push(s);
      };
      into(grid);
      if (walkable(s)) into(floorGrid);
    }
}
export function qasrInside(x: number, z: number) {
  let inside = false;
  for (
    let i = 0, j = QASR_OUTLINE.length - 1;
    i < QASR_OUTLINE.length;
    j = i++
  ) {
    const a = QASR_OUTLINE[i],
      b = QASR_OUTLINE[j];
    if (
      a.z > z !== b.z > z &&
      x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x
    )
      inside = !inside;
  }
  return inside;
}
export function qasrFloorAt(x: number, z: number): number {
  let y = 0;
  for (const s of floorGrid.get(key(x, z)) ?? []) {
    if (walkable(s) && within(x, s.x, s.w) && within(z, s.z, s.d))
      y = Math.max(y, top(s));
  }
  return y;
}
export function qasrPointClear(
  x: number,
  z: number,
  y: number,
  radius = 0.36,
  height = 1.8,
): boolean {
  const b = QASR_BOUNDS;
  if (
    ![x, z, y, radius, height].every(Number.isFinite) ||
    radius < 0 ||
    height <= 0 ||
    x - radius < b.minX ||
    x + radius > b.maxX ||
    z - radius < b.minZ ||
    z + radius > b.maxZ ||
    !qasrInside(x, z)
  )
    return false;
  for (const s of radius <= 1.6 ? (grid.get(key(x, z)) ?? []) : QASR_SOLIDS) {
    // Supporting surfaces and the next legal autostep do not block navigation.
    if (
      top(s) <= y + 1e-6 ||
      bottom(s) >= y + height ||
      (walkable(s) && bottom(s) <= y + 1e-6 && top(s) <= y + 0.25 + 1e-6)
    )
      continue;
    const dx = Math.max(0, Math.abs(x - s.x) - s.w / 2);
    const dz = Math.max(0, Math.abs(z - s.z) - s.d / 2);
    if (dx * dx + dz * dz <= radius * radius) return false;
  }
  return true;
}
export function qasrEdgeClear(
  a: QasrPoint,
  b: QasrPoint,
  radius = 0.36,
  height = 1.8,
): boolean {
  if (
    ![a.x, a.y, a.z, b.x, b.y, b.z, radius, height].every(Number.isFinite) ||
    radius < 0 ||
    height <= 0
  )
    return false;
  if (
    Math.abs(qasrFloorAt(a.x, a.z) - a.y) > 0.02 ||
    Math.abs(qasrFloorAt(b.x, b.z) - b.y) > 0.02
  )
    return false;
  const samples = Math.max(
    1,
    Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1),
  );
  let last = a.y;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples,
      x = a.x + (b.x - a.x) * t,
      z = a.z + (b.z - a.z) * t,
      y = qasrFloorAt(x, z);
    if (
      Math.abs(y - last) > 0.25 + 1e-6 ||
      !qasrPointClear(x, z, y, radius, height)
    )
      return false;
    last = y;
  }
  return true;
}
export function qasrLineClear(a: QasrPoint, b: QasrPoint): boolean {
  if (![a.x, a.y, a.z, b.x, b.y, b.z].every(Number.isFinite)) return false;
  const minX = Math.min(a.x, b.x),
    maxX = Math.max(a.x, b.x),
    minZ = Math.min(a.z, b.z),
    maxZ = Math.max(a.z, b.z),
    minY = Math.min(a.y, b.y),
    maxY = Math.max(a.y, b.y);
  for (const s of QASR_SOLIDS) {
    if (
      s.x + s.w / 2 < minX ||
      s.x - s.w / 2 > maxX ||
      s.z + s.d / 2 < minZ ||
      s.z - s.d / 2 > maxZ ||
      top(s) < minY ||
      bottom(s) > maxY
    )
      continue;
    // Exact segment/AABB slab intersection; overhead arch blocks only rays at its height.
    let lo = 0,
      hi = 1;
    const axes = [
      [a.x, b.x - a.x, s.x - s.w / 2, s.x + s.w / 2],
      [a.y, b.y - a.y, bottom(s), top(s)],
      [a.z, b.z - a.z, s.z - s.d / 2, s.z + s.d / 2],
    ];
    for (const [start, delta, min, max] of axes) {
      if (Math.abs(delta) < 1e-9) {
        if (start < min || start > max) {
          lo = 1;
          hi = 0;
          break;
        }
      } else {
        const t0 = (min - start) / delta,
          t1 = (max - start) / delta;
        lo = Math.max(lo, Math.min(t0, t1));
        hi = Math.min(hi, Math.max(t0, t1));
        if (lo > hi) break;
      }
    }
    if (lo <= hi) return false;
  }
  return true;
}
const node = (id: string, x: number, z: number): QasrNavNode => ({
  id,
  x,
  z,
  y: qasrFloorAt(x, z),
});
export const QASR_NAV_NODES: readonly QasrNavNode[] = [
  ["ct", 1, -28],
  ["ct-gate", 1, -24.4],
  ["ct-west", -7, -26],
  ["cistern-street", -13.6, -23.8],
  ["b-north-entry", -20.5, -21.5],
  ["b-north", -20.7, -18],
  ["b", -21, -13],
  ["b-west", -28.0, -11.2],
  ["b-court-west", -30, -17.8],
  ["b-court-north", -25.7, -21.3],
  ["b-south", -22.1, -8.8],
  ["b-cross", -24.2, -4.8],
  ["west-mid", -26.9, 1],
  ["west-inner", -27, 4.9],
  ["west", -27, 8],
  ["west-south", -27.4, 12.4],
  ["west-door", -26.9, 15.1],
  ["west-court", -24.6, 18.3],
  ["west-join", -17.3, 21.2],
  ["t-west", -16.8, 25.9],
  ["t-west-gate", -10.2, 28.0],
  ["t-yard-rear", -12.4, 28.75],
  ["t-yard-turn", -15.5, 28.2],
  ["t", -2, 26.4],
  ["t-gate", -6, 24.4],
  ["t-square", -5.8, 21.3],
  ["mid-cut", -3.1, 15.7],
  ["mid-in", -0.3, 11.9],
  ["souk-bend-north", 1.15, 12.65],
  ["souk-bend-south", 1.15, 14.35],
  ["center-south", 0.1, 7.4],
  ["mid-south", 0, 3.8],
  ["mid-sw", -2.65, 2.4],
  ["mid-west", -2.0, 0.2],
  ["mid-nw", -2.7, -2.5],
  ["mid-north", 0, -3.3],
  ["mid-ne", 2.4, -2.5],
  ["mid-east", 2.4, 0.15],
  ["mid-se", 2.6, 2.6],
  ["center-north", 0.2, -8.5],
  ["ct-turn", 3.4, -12.1],
  ["ct-spine", 1.4, -17.6],
  ["north-entry", 1, -21.6],
  ["east-north-join", 6, -27.5],
  ["customs-bend", 6.5, -23.1],
  ["customs-underpass", 12.1, -22.6],
  ["customs-street", 15.8, -23.7],
  ["north-east", 12.6, -27.1],
  ["a-north-entry", 21, -25.1],
  ["a-north-step", 21, -21.5],
  ["a", 21, -16],
  ["a-south-step", 21, -10.5],
  ["a-south-base", 21, -7],
  ["a-outside", 29.7, -16],
  ["a-outer-spur", 29.8, -11.8],
  ["a-east-end", 28.0, -12.1],
  ["a-cross", 23.4, -3.8],
  ["east-door", 17.2, -1.7],
  ["east-inner", 17.3, 1.9],
  ["east", 17.2, 5.2],
  ["east-south", 17.3, 10.6],
  ["east-outside", 23.2, 6.6],
  ["east-fountain", 23.0, 3.0],
  ["east-cross", 16.9, 14.4],
  ["east-court", 16.0, 18.6],
  ["t-east", 8.8, 20.0],
  ["east-walk", 5.0, 23.2],
  ["south-turn", -0.3, 23.7],
  ["west-arch", -15.7, -4.8],
  ["bath-inner", -11.8, -4.8],
  ["bath-east", -8.3, -4.3],
  ["dyers-junction", -18.7, -5.1],
  ["west-loop", -16.0, -9.6],
  ["cistern-west", -6, -3.6],
  ["alley-west", -8, 1.9],
  ["dye-door", -23.2, 8.0],
  ["dye-door-cut", -24.2, 8],
  ["dye-back", -16.3, 5],
  ["west-cut", -15.3, 11.7],
  ["dye-stairs", -12.25, 12.9],
  ["dye-riser", -12.25, 10],
  ["dyers-balcony", -12.25, 4.7],
  ["dye-boost", -10, 4.7],
  ["west-arc", -7.9, 11.4],
  ["mail-ramp-start", 0.6, -6.1],
  ["mail-ramp", 3.1, -6.1],
  ["mail-balcony", 6.7, -6.1],
  ["mail-boost", 6.7, -3.2],
  ["east-arch", 10.7, -0.65],
  ["east-cut", 12.5, 6.8],
  ["saffron-passage", 11.9, 10.8],
  ["saffron-corner", 9.4, 14.4],
  ["saffron-street", 7.4, 16.9],
  ["south-well", -3.1, 23.8],
  ["clock-square", -3.7, -9.2],
  ["indigo-bypass", -29.1, -5.5],
  ["east-outer-turn", 27.7, -4.4],
  ["a-rear", 29.7, -21.6],
].map(([id, x, z]) => node(String(id), Number(x), Number(z)));
// Prevalidated street graph baked offline. Tests re-sweep each link with the actual
// character radius in both directions. No graph building on mobile startup.
export const QASR_NAV_EDGES: readonly [string, string][] = [
  ["ct", "ct-gate"],
  ["ct", "ct-west"],
  ["ct", "ct-spine"],
  ["ct", "north-entry"],
  ["ct", "east-north-join"],
  ["ct", "customs-bend"],
  ["ct-gate", "ct-spine"],
  ["ct-gate", "north-entry"],
  ["ct-gate", "east-north-join"],
  ["ct-west", "cistern-street"],
  ["cistern-street", "b-north-entry"],
  ["b-north-entry", "b-north"],
  ["b-north-entry", "b"],
  ["b-north-entry", "b-court-west"],
  ["b-north-entry", "b-court-north"],
  ["b-north", "b"],
  ["b-north", "b-court-west"],
  ["b-north", "b-south"],
  ["b", "b-west"],
  ["b", "b-south"],
  ["b", "b-cross"],
  ["b", "dyers-junction"],
  ["b-west", "b-cross"],
  ["b-west", "indigo-bypass"],
  ["b-court-west", "b-court-north"],
  ["b-south", "b-cross"],
  ["b-south", "west-arch"],
  ["b-south", "dyers-junction"],
  ["b-south", "west-loop"],
  ["b-south", "indigo-bypass"],
  ["b-cross", "west-mid"],
  ["b-cross", "west-inner"],
  ["b-cross", "west-arch"],
  ["b-cross", "dyers-junction"],
  ["b-cross", "indigo-bypass"],
  ["west-mid", "west-inner"],
  ["west-mid", "west"],
  ["west-mid", "dye-door-cut"],
  ["west-mid", "indigo-bypass"],
  ["west-inner", "west"],
  ["west-inner", "west-south"],
  ["west-inner", "west-door"],
  ["west-inner", "dye-door"],
  ["west-inner", "dye-door-cut"],
  ["west-inner", "indigo-bypass"],
  ["west", "west-south"],
  ["west", "west-door"],
  ["west", "west-court"],
  ["west", "dye-door"],
  ["west", "dye-door-cut"],
  ["west-south", "west-door"],
  ["west-south", "west-court"],
  ["west-south", "dye-door"],
  ["west-south", "dye-door-cut"],
  ["west-door", "west-court"],
  ["west-door", "dye-door-cut"],
  ["west-court", "west-join"],
  ["west-join", "t-west"],
  ["west-join", "t-yard-turn"],
  ["west-join", "west-cut"],
  ["t-west", "t-yard-turn"],
  ["t-west-gate", "t-yard-rear"],
  ["t-west-gate", "t"],
  ["t-west-gate", "t-gate"],
  ["t-yard-rear", "t-yard-turn"],
  ["t-yard-rear", "t"],
  ["t", "t-gate"],
  ["t", "mid-cut"],
  ["t", "east-walk"],
  ["t", "south-turn"],
  ["t-gate", "t-square"],
  ["t-square", "south-turn"],
  ["t-square", "west-arc"],
  ["t-square", "south-well"],
  ["mid-cut", "south-turn"],
  ["mid-cut", "dye-stairs"],
  ["mid-cut", "west-arc"],
  ["mid-in", "center-south"],
  ["mid-in", "mid-south"],
  ["mid-in", "mid-sw"],
  ["mid-in", "mid-se"],
  ["mid-in", "west-arc"],
  ["center-south", "mid-south"],
  ["center-south", "mid-sw"],
  ["center-south", "mid-west"],
  ["center-south", "mid-nw"],
  ["center-south", "mid-ne"],
  ["center-south", "mid-east"],
  ["center-south", "mid-se"],
  ["center-south", "alley-west"],
  ["mid-south", "mid-sw"],
  ["mid-south", "mid-east"],
  ["mid-south", "mid-se"],
  ["mid-south", "alley-west"],
  ["mid-south", "dye-boost"],
  ["mid-south", "mail-boost"],
  ["mid-sw", "mid-west"],
  ["mid-sw", "mid-se"],
  ["mid-sw", "bath-east"],
  ["mid-sw", "alley-west"],
  ["mid-sw", "dye-boost"],
  ["mid-west", "mid-nw"],
  ["mid-west", "center-north"],
  ["mid-west", "alley-west"],
  ["mid-west", "dye-boost"],
  ["mid-west", "clock-square"],
  ["mid-nw", "mid-north"],
  ["mid-nw", "mid-ne"],
  ["mid-nw", "center-north"],
  ["mid-nw", "bath-inner"],
  ["mid-nw", "bath-east"],
  ["mid-nw", "cistern-west"],
  ["mid-nw", "mail-ramp-start"],
  ["mid-nw", "mail-ramp"],
  ["mid-nw", "mail-boost"],
  ["mid-nw", "clock-square"],
  ["mid-north", "mid-ne"],
  ["mid-north", "center-north"],
  ["mid-north", "bath-east"],
  ["mid-north", "cistern-west"],
  ["mid-north", "mail-ramp-start"],
  ["mid-north", "mail-boost"],
  ["mid-north", "clock-square"],
  ["mid-ne", "mid-east"],
  ["mid-ne", "bath-east"],
  ["mid-ne", "cistern-west"],
  ["mid-ne", "mail-boost"],
  ["mid-ne", "east-arch"],
  ["mid-ne", "clock-square"],
  ["mid-east", "mid-se"],
  ["mid-east", "mail-ramp-start"],
  ["mid-east", "mail-boost"],
  ["mid-east", "east-arch"],
  ["mid-se", "alley-west"],
  ["mid-se", "mail-ramp-start"],
  ["center-north", "ct-turn"],
  ["center-north", "ct-spine"],
  ["center-north", "cistern-west"],
  ["center-north", "mail-ramp-start"],
  ["center-north", "clock-square"],
  ["ct-turn", "ct-spine"],
  ["ct-turn", "north-entry"],
  ["ct-turn", "clock-square"],
  ["ct-spine", "north-entry"],
  ["ct-spine", "customs-bend"],
  ["ct-spine", "clock-square"],
  ["north-entry", "customs-bend"],
  ["east-north-join", "customs-bend"],
  ["customs-bend", "customs-underpass"],
  ["customs-bend", "customs-street"],
  ["customs-underpass", "customs-street"],
  ["customs-underpass", "north-east"],
  ["customs-underpass", "a-north-entry"],
  ["customs-street", "north-east"],
  ["customs-street", "a-north-entry"],
  ["north-east", "a-north-entry"],
  ["north-east", "a-north-step"],
  ["a-north-entry", "a-north-step"],
  ["a-north-entry", "a"],
  ["a-north-step", "a"],
  ["a", "a-south-step"],
  ["a", "a-south-base"],
  ["a-south-step", "a-south-base"],
  ["a-south-step", "a-cross"],
  ["a-south-step", "east-door"],
  ["a-south-base", "a-cross"],
  ["a-south-base", "east-door"],
  ["a-south-base", "east-inner"],
  ["a-outside", "a-outer-spur"],
  ["a-outside", "a-rear"],
  ["a-outer-spur", "a-east-end"],
  ["a-outer-spur", "a-rear"],
  ["a-east-end", "east-outer-turn"],
  ["a-cross", "east-door"],
  ["a-cross", "east-outer-turn"],
  ["east-door", "east-inner"],
  ["east-door", "east"],
  ["east-door", "east-arch"],
  ["east-door", "east-outer-turn"],
  ["east-inner", "east"],
  ["east-inner", "east-south"],
  ["east-inner", "east-outside"],
  ["east-inner", "east-cut"],
  ["east", "east-south"],
  ["east", "east-outside"],
  ["east", "east-fountain"],
  ["east", "east-cross"],
  ["east-south", "east-cross"],
  ["east-south", "east-court"],
  ["east-outside", "east-fountain"],
  ["east-fountain", "east-outer-turn"],
  ["east-cross", "east-court"],
  ["east-court", "t-east"],
  ["east-court", "saffron-street"],
  ["t-east", "east-walk"],
  ["t-east", "south-turn"],
  ["t-east", "saffron-corner"],
  ["t-east", "saffron-street"],
  ["east-walk", "south-turn"],
  ["east-walk", "saffron-corner"],
  ["east-walk", "saffron-street"],
  ["east-walk", "south-well"],
  ["south-turn", "south-well"],
  ["west-arch", "bath-inner"],
  ["west-arch", "bath-east"],
  ["west-arch", "dyers-junction"],
  ["west-arch", "cistern-west"],
  ["bath-inner", "bath-east"],
  ["bath-inner", "dyers-junction"],
  ["bath-inner", "cistern-west"],
  ["bath-inner", "clock-square"],
  ["bath-east", "dyers-junction"],
  ["bath-east", "cistern-west"],
  ["bath-east", "alley-west"],
  ["dyers-junction", "indigo-bypass"],
  ["cistern-west", "alley-west"],
  ["cistern-west", "dye-boost"],
  ["cistern-west", "mail-ramp-start"],
  ["cistern-west", "mail-ramp"],
  ["alley-west", "dye-boost"],
  ["alley-west", "west-arc"],
  ["dye-door", "dye-door-cut"],
  ["dye-back", "west-cut"],
  ["dye-stairs", "dye-riser"],
  ["dye-stairs", "dyers-balcony"],
  ["dye-riser", "dyers-balcony"],
  ["dye-boost", "west-arc"],
  ["mail-ramp-start", "mail-ramp"],
  ["mail-ramp-start", "mail-balcony"],
  ["mail-ramp-start", "clock-square"],
  ["mail-ramp", "mail-balcony"],
  ["mail-ramp", "clock-square"],
  ["mail-boost", "east-arch"],
  ["east-arch", "east-cut"],
  ["east-cut", "saffron-passage"],
  ["saffron-corner", "saffron-street"],
  ["souk-bend-north", "mid-in"],
  ["souk-bend-north", "souk-bend-south"],
  ["souk-bend-north", "center-south"],
  ["souk-bend-south", "mid-cut"],
];
