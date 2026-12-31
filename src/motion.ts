import { Arsenal, clamp } from './simulation'

// Absolute grip position in centimetres, then pitch, yaw and roll in radians.
type Pose = [number, number, number, number, number, number]
type Key = [number, ...Pose]
const rest: Pose[] = [
  [17.6, -11.2, -29.8, 0.008, -0.045, -0.058],
  [14.4, -6.1, -35.6, 0.012, -0.025, -0.048],
  [19.7, -12.8, -38, 0.343, 0.98, 2.56],
]
const inspect: Key[][] = [
  [
    [0.23, 10, -10, -42, 0.19, 0.49, -0.69],
    [0.43, 9, -7, -45, 0.14, 0.95, -0.47],
    [0.66, 8, -8, -42, 0.1, 0.76, 0.53],
    [0.83, 10, -10, -39, 0.02, 0.4, 0.36],
  ],
  [
    [0.19, 7, -7, -39, 0.45, 0.26, -0.46],
    [0.41, 6, -6, -37, 0.36, 0.91, -0.8],
    [0.63, 3, -7, -37, 0.21, 0.56, 0.58],
    [0.82, 7, -10, -39, 0.09, 0.19, 0.31],
  ],
  [
    [0.23, 11, -7, -39, 0.78, 0.36, 2.66],
    [0.42, 8, -6, -38, 0.41, 1.12, 2.97],
    [0.68, 10, -5, -40, 0.24, 1.16, 5.63],
    [0.86, 15, -9, -41, 0.55, 0.72, 3.8],
  ],
]
const draw: Key[][] = [
  [
    [0, 18, -34, -30, -0.69, 0.67, -0.64],
    [0.58, 16, -12, -35, 0.102, 0.32, -0.29],
  ],
  [
    [0, 9, -30, -24, 0.64, 0.19, 0.58],
    [0.51, 9, -10, -34, 0.29, 0.12, 0.06],
  ],
  [
    [0, 28, -27, -29, -0.45, 1.4, 3.81],
    [0.52, 17, -10, -36, 0.68, 0.97, 2.93],
  ],
]
const strikes: Key[][] = [
  [
    [0.17, 25, -10, -34, 0.4, 0.45, 2.46],
    [0.46, -5, -9, -53, 0.02, 1.12, 1.66],
    [0.66, -10, -14, -44, -0.3, 1.54, 1.76],
  ],
  [
    [0.22, 0, -15, -35, -0.3, 1.77, 4.33],
    [0.48, 12, -7, -54, 0.26, 0.41, 4.68],
    [0.71, 28, -9, -41, 0.54, -0.22, 4.07],
  ],
  [
    [0.24, 21, -10, -26, 0.21, 0.31, 3.27],
    [0.45, 4, -4, -64, 0.04, 0.07, 3.4],
    [0.56, 3, -4, -66, 0.01, 0.05, 3.33],
    [0.76, 13, -13, -42, -0.19, 0.47, 2.96],
  ],
]
const reload: Key[][] = [
  [
    [0.21, 14, -7, -43, 0.12, 0.51, -0.47],
    [0.49, 14, -8, -44, 0.17, 0.59, -0.57],
    [0.68, 13, -6, -42, 0.13, 0.48, -0.51],
    [0.84, 11, -9, -42, 0.14, 0.31, 0.29],
  ],
  [
    [0.14, 12, -6, -35, 0.3, 0.26, 0.45],
    [0.38, 11, -6, -36, 0.36, 0.38, 0.68],
    [0.65, 10, -6, -37, 0.29, 0.26, 0.53],
    [0.84, 8, -7, -35, 0.19, 0.29, -0.19],
  ],
]
// Special handling for top-fed, hinged and revolving parts. Keep the
// rest key identical to the slot so the return pose cannot jump on exit.
const topMagazine: Key[] = [
  [0.17, 15, -12, -43, 0.06, 0.44, 0.22],
  [0.32, 13, -12, -45, 0.05, 0.72, 0.46],
  [0.49, 12, -10, -46, 0.09, 0.83, 0.23],
  [0.69, 13, -12, -45, 0.06, 0.71, 0.47],
  [0.82, 14, -11, -42, 0.07, 0.42, 0.16],
]
const rearMagazine: Key[] = [
  [0.21, 11, -6, -47, 0.11, 0.38, -0.81],
  [0.48, 10, -5, -50, 0.09, 0.61, -0.95],
  [0.67, 10, -6, -49, 0.1, 0.48, -0.82],
  [0.84, 11, -11, -41, 0.05, 0.29, 0.16],
]
const breakOpen: Key[] = [
  [0.14, 14, -7, -39, 0.16, 0.26, -0.04],
  [0.32, 11, -6, -42, 0.19, 0.45, 0.21],
  [0.59, 9, -5, -43, 0.24, 0.53, 0.28],
  [0.73, 12, -7, -39, 0.07, 0.44, 0.17],
  [0.88, 14, -10, -36, 0.12, 0.26, -0.05],
]
const tubular: Key[] = [
  [0.18, 15, -9, -41, 0.13, 0.5, -0.87],
  [0.36, 14, -7, -43, 0.08, 0.59, -1.2],
  [0.68, 13, -8, -43, 0.1, 0.61, -1.14],
  [0.82, 12, -9, -41, 0.02, 0.42, -0.8],
]
const cylinder: Key[] = [
  [0.17, 10, -7, -39, 0.39, 0.27, 0.15],
  [0.29, 9, -7, -41, 0.81, 0.47, 0.74],
  [0.44, 9, -7, -41, 0.65, 0.51, 0.38],
  [0.64, 9, -6, -41, -0.16, 0.5, 0.09],
  [0.81, 10, -9, -39, -0.13, 0.43, -0.33],
  [0.92, 12, -7, -36, 0.09, 0.23, 0.17],
]
const reloadById: Record<string, Key[]> = {
  p90: topMagazine,
  famas: rearMagazine,
  sawedoff: breakOpen,
  nova: tubular,
  spas: tubular,
  xm1014: tubular,
  revolver: cylinder,
}

const lowSweep: Key[] = [
  [0.19, 13, -10, -39, 0.21, 0.4, -0.17],
  [0.39, 10, -6, -46, 0.05, 1.04, -0.26],
  [0.61, 8, -9, -47, 0.15, 0.88, 0.84],
  [0.78, 10, -10, -41, 0.08, 0.41, 0.69],
]
const scopeCheck: Key[] = [
  [0.24, 11, -11, -42, 0.11, 0.27, -0.55],
  [0.43, 8, -9, -48, 0.11, 0.88, -0.43],
  [0.57, 7, -8, -47, 0.13, 0.89, 0.34],
  [0.73, 9, -11, -40, 0.1, 0.2, 0.3],
  [0.88, 14, -11, -36, 0.09, 0.09, -0.09],
]
const drumCheck: Key[] = [
  [0.17, 8, -6, -37, 0.39, 0.39, -0.29],
  [0.36, 5, -4, -38, 0.33, 1.12, -0.51],
  [0.53, 3, -7, -34, 0.48, 0.71, 0.18],
  [0.76, 5, -8, -37, 0.26, 0.81, 1.07],
  [0.88, 9, -10, -39, 0.06, 0.36, 0.33],
]
const shortCheck: Key[] = [
  [0.22, 8, -8, -41, 0.26, 0.61, -0.87],
  [0.4, 6, -6, -45, 0.14, 1.09, -0.46],
  [0.57, 5, -5, -40, 0.12, 0.92, 0.16],
  [0.74, 10, -9, -43, 0.26, 0.5, 0.61],
]
const inspectionById: Record<string, Key[]> = {
  revolver: drumCheck,
  nova: lowSweep,
  spas: lowSweep,
  xm1014: lowSweep,
  sawedoff: lowSweep,
  awp: scopeCheck,
  scout: scopeCheck,
  g3sg1: scopeCheck,
  mac10: shortCheck,
  mp7: shortCheck,
  p90: shortCheck,
}

export function pose(w: Arsenal): Pose {
  const i = w.slot,
    t = w.progress
  const keys =
    w.action === 'inspect'
      ? (inspectionById[w.gun.id] ?? inspect[i])
      : w.action === 'draw'
        ? draw[i]
        : w.action === 'slash'
          ? strikes[w.strike]
          : w.action === 'reload'
            ? (reloadById[w.gun.id] ?? reload[i])
            : undefined
  const home = rest[i]
  if (!keys) return home
  // Ease in and out at the action endpoints, but do not stop at each
  // intermediate key. Monotone Hermite tangents keep the view in its authored
  // envelope (no overshoot or abrupt velocity discontinuity between keys).
  const curve: Key[] =
    keys[0]?.[0] === 0
      ? [...keys, [1, ...home]]
      : [[0, ...home], ...keys, [1, ...home]]
  const slope = (n: number, j: number) => {
    if (n === 0 || n === curve.length - 1) return 0
    const a = curve[n - 1],
      b = curve[n],
      c = curve[n + 1]
    const left = (b[j] - a[j]) / (b[0] - a[0])
    const right = (c[j] - b[j]) / (c[0] - b[0])
    return left * right > 0 ? (2 * left * right) / (left + right) : 0
  }
  const n = Math.min(
    curve.length - 2,
    Math.max(0, curve.findIndex((key) => key[0] > t) - 1),
  )
  const segment = t >= 1 ? curve.length - 2 : n
  const a = curve[segment],
    b = curve[segment + 1]
  const d = b[0] - a[0]
  const u = clamp((t - a[0]) / d)
  const u2 = u * u,
    u3 = u2 * u
  return home.map((_, j) => {
    const axis = j + 1
    return (
      (2 * u3 - 3 * u2 + 1) * a[axis] +
      (u3 - 2 * u2 + u) * d * slope(segment, axis) +
      (-2 * u3 + 3 * u2) * b[axis] +
      (u3 - u2) * d * slope(segment + 1, axis)
    )
  }) as Pose
}
