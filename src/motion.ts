import { readyPose } from './view-framing'
import { Arsenal, clamp } from './simulation'

// Absolute grip position in centimetres, then pitch, yaw and roll in radians.
type Pose = [number, number, number, number, number, number]
type Key = [number, ...Pose]
const rest: Pose[] = [
  [17.6, -11.2, -29.8, 0.008, -0.045, -0.058],
  [14.4, -6.1, -35.6, 0.012, -0.025, -0.048],
  [17.8, -12.64, -33, 0.3, 0.895, 2.45],
]
// The shoulder brings the gun across the chest. Let the sights lead
// that arc, then show the side without rolling the wrists under the stock.
const inspect: Key[][] = [
  [
    [0.215, 12, -9.6, -39, 0.13, 0.59, -0.22],
    [0.418, 9.5, -6.9, -44, 0.09, 1.14, -0.12],
    [0.658, 8.6, -7.9, -42, 0.075, 0.86, 0.24],
    [0.813, 11.7, -9.6, -38, 0.02, 0.44, 0.15],
  ],
  [
    [0.21, 13, -5.8, -36, 0.31, 0.55, -0.15],
    [0.404, 15, -4.7, -38, 0.29, 1.14, -0.2],
    [0.654, 11, -5.3, -37, 0.22, 0.81, 0.27],
    [0.812, 11.5, -7.7, -37, 0.13, 0.37, 0.16],
  ],
]
const draw: Key[][] = [
  [
    [0, 20, -32, -31, -0.31, 0.43, -0.32],
    [0.56, 16, -12.9, -33, 0.037, 0.16, -0.13],
  ],
  [
    [0, 14, -28, -28, 0.31, 0.19, 0.26],
    [0.52, 13, -9.3, -34, 0.15, 0.11, 0.04],
  ],
  [
    [0, 28, -27, -29, -0.45, 1.4, 3.81],
    [0.52, 17, -10, -36, 0.68, 0.97, 2.93],
  ],
]
// Keep the incoming mass on the same side as the grip. Light weapons
// arrive high, long barrels rise in a slower arc, and the heavy box settles
// below the line of sight. All converge on the same authored rest pose.
const drawByCategory: Record<string, Key[]> = {
  shotguns: [
    [0, 25, -30, -30, -0.3, 0.26, 0.23],
    [0.45, 20, -16.3, -33, -0.1, 0.21, 0.13],
    [0.76, 17, -11.8, -29, 0.028, 0.05, -0.045],
  ],
  smgs: [
    [0, 13, -29, -26, 0.006, 0.39, -0.34],
    [0.51, 15, -13.1, -30, 0.06, 0.16, -0.15],
    [0.78, 17, -11.6, -28, 0.032, 0.04, -0.05],
  ],
  snipers: [
    [0, 26, -33, -31, -0.35, 0.11, -0.26],
    [0.48, 21, -16, -33, -0.07, 0.16, -0.14],
    [0.8, 17.8, -12.6, -29, 0.017, 0.04, -0.04],
  ],
  machineguns: [
    [0, 16, -35, -31, -0.31, 0.32, 0.27],
    [0.46, 16.4, -17.3, -35, -0.07, 0.17, 0.15],
    [0.78, 17.4, -13.3, -30, 0.012, 0.04, -0.015],
  ],
}
const drawById: Record<string, Key[]> = {
  sawedoff: [
    [0, 25, -29, -25, 0.09, 0.48, 0.28],
    [0.51, 20, -13, -31, 0.11, 0.2, 0.12],
    [0.78, 17.7, -11.5, -29, 0.038, 0.06, -0.04],
  ],
  revolver: [
    [0, 22, -27, -25, -0.19, 0.28, 0.34],
    [0.47, 16, -10.1, -32, 0.24, 0.17, 0.13],
    [0.78, 14.5, -6.3, -35, 0.065, 0.04, -0.045],
  ],
  'knife-t': [
    [0, 8, -23, -21, -0.32, 2.01, 3.43],
    [0.42, 14, -12, -32, 0.51, 1.48, 3.12],
    [0.72, 20, -11, -38, 0.41, 0.89, 2.79],
  ],
}
const silencerCheck: Key[] = [
  [0.22, 10.4, -6.4, -39, 0.14, 0.66, -0.16],
  [0.4, 10, -5.9, -40, 0.11, 0.84, -0.04],
  [0.61, 10.6, -6.1, -39.5, 0.16, 0.8, -0.15],
  [0.79, 10, -6.3, -38, 0.21, 0.43, -0.23],
]
// Two opposing sweeps and a longer thrust. Keep the elbow below the
// blade, including the follow-through, with the same grip as inspection.
const strikes: Key[][] = [
  [
    [0.17, 24, -10, -34, 0.48, 0.92, 2.77],
    [0.46, 2, -6, -48, 0.09, 1.56, 2.93],
    [0.66, -6, -12, -43, -0.14, 1.87, 3.35],
  ],
  [
    [0.22, 3, -13, -35, -0.15, 1.86, 3.5],
    [0.48, 12, -7, -54, 0.26, 1.1, 3.75],
    [0.71, 26, -9, -41, 0.54, 0.74, 3.27],
  ],
  [
    [0.24, 21, -10, -27, 0.21, 0.8, 2.91],
    [0.45, 5, -5, -58, 0.23, 0.56, 3.83],
    [0.56, 4, -5, -61, 0.22, 0.47, 3.86],
    [0.76, 13, -13, -42, -0.085, 0.82, 3.24],
  ],
]
const reload: Key[][] = [
  [
    [0.21, 14, -7.8, -40, 0.11, 0.46, -0.25],
    [0.49, 14, -7, -42, 0.15, 0.57, -0.34],
    [0.68, 13, -6.7, -41, 0.12, 0.51, -0.27],
    [0.819, 13.3, -9.7, -38, 0.1, 0.29, 0.09],
  ],
  [
    [0.165, 13, -6.4, -35, 0.25, 0.25, 0.23],
    [0.38, 12, -6, -36, 0.32, 0.4, 0.36],
    [0.65, 11, -5.8, -37, 0.29, 0.31, 0.3],
    [0.835, 11.7, -7.1, -35, 0.16, 0.28, -0.09],
  ],
]
// Special handling for top-fed, hinged and revolving parts. Keep the
// rest key identical to the slot so the return pose cannot jump on exit.
const topMagazine: Key[] = [
  [0.17, 15, -12, -43, 0.06, 0.44, 0.13],
  [0.32, 13, -12, -45, 0.05, 0.72, 0.31],
  [0.49, 12, -10, -46, 0.09, 0.83, 0.21],
  [0.69, 13, -12, -45, 0.06, 0.71, 0.33],
  [0.82, 14, -11, -42, 0.07, 0.42, 0.13],
]
const rearMagazine: Key[] = [
  [0.21, 11, -6, -47, 0.11, 0.38, -0.31],
  [0.48, 10, -5, -50, 0.09, 0.61, -0.42],
  [0.67, 10, -6, -49, 0.1, 0.48, -0.33],
  [0.84, 11, -11, -41, 0.05, 0.29, 0.06],
]
const breakOpen: Key[] = [
  [0.14, 14, -7, -39, 0.16, 0.26, -0.04],
  [0.32, 11, -6, -42, 0.19, 0.45, 0.21],
  [0.59, 9, -5, -43, 0.24, 0.53, 0.28],
  [0.73, 12, -7, -39, 0.07, 0.44, 0.17],
  [0.88, 14, -10, -36, 0.12, 0.26, -0.05],
]
const tubular: Key[] = [
  [0.18, 15, -9, -41, 0.13, 0.5, -0.38],
  [0.36, 14, -7, -43, 0.08, 0.59, -0.55],
  [0.68, 13, -8, -43, 0.1, 0.61, -0.51],
  [0.82, 12, -9, -41, 0.02, 0.42, -0.32],
]
const cylinder: Key[] = [
  [0.17, 10, -7, -39, 0.39, 0.27, 0.08],
  [0.29, 9, -7, -41, 0.81, 0.47, 0.32],
  [0.44, 9, -7, -41, 0.65, 0.51, 0.27],
  [0.64, 9, -6, -41, -0.16, 0.5, 0.11],
  [0.81, 10, -9, -39, -0.13, 0.43, -0.16],
  [0.92, 12, -7, -36, 0.09, 0.23, 0.025],
]
// The hand comes underneath a short grip magazine. The belt box is
// lifted toward the player instead and leaves room for the hanging links.
const gripMagazine: Key[] = [
  [0.19, 13, -5, -42, 0.29, 0.57, -0.28],
  [0.36, 12, -3.4, -43, 0.26, 0.77, -0.38],
  [0.61, 11, -4.1, -42, 0.25, 0.72, -0.33],
  [0.7, 10.2, -3.5, -43, 0.23, 0.64, -0.29],
  [0.84, 13, -9.1, -39, 0.08, 0.38, 0.08],
]
const beltBox: Key[] = [
  [0.19, 16, -9, -44, 0.04, 0.41, -0.18],
  [0.38, 15, -7, -47, 0.11, 0.66, -0.3],
  [0.57, 14, -8, -48, 0.15, 0.65, -0.25],
  [0.69, 13, -6.7, -48.5, 0.12, 0.59, -0.32],
  [0.77, 13, -7.5, -48, 0.17, 0.47, -0.17],
  [0.87, 12, -8, -44, 0.11, 0.3, 0.09],
]
const reloadById: Record<string, Key[]> = {
  mp7: gripMagazine,
  mac10: gripMagazine,
  m249: beltBox,
  p90: topMagazine,
  famas: rearMagazine,
  sawedoff: breakOpen,
  nova: tubular,
  spas: tubular,
  xm1014: tubular,
  revolver: cylinder,
}

const lowSweep: Key[] = [
  [0.19, 13, -10, -39, 0.21, 0.4, -0.12],
  [0.39, 10, -6, -46, 0.05, 1.04, -0.17],
  [0.61, 8, -9, -47, 0.15, 0.88, 0.32],
  [0.78, 10, -10, -41, 0.08, 0.41, 0.21],
]
const scopeCheck: Key[] = [
  [0.24, 11, -11, -42, 0.11, 0.27, -0.19],
  [0.43, 8, -9, -48, 0.11, 0.88, -0.13],
  [0.57, 7, -8, -47, 0.13, 0.89, 0.19],
  [0.73, 9, -11, -40, 0.1, 0.2, 0.15],
  [0.88, 14, -11, -36, 0.09, 0.09, -0.04],
]
const drumCheck: Key[] = [
  [0.19, 12.5, -6, -37, 0.31, 0.54, -0.17],
  [0.39, 15, -4.7, -39, 0.28, 1.17, -0.24],
  [0.565, 11.5, -5.2, -36, 0.37, 0.95, 0.07],
  [0.73, 10.1, -6.6, -37, 0.22, 0.69, 0.36],
  [0.86, 12.4, -8, -37, 0.09, 0.33, 0.18],
]
const shortCheck: Key[] = [
  [0.2, 11.5, -8, -39, 0.16, 0.56, -0.27],
  [0.4, 8, -6, -43, 0.09, 1.18, -0.13],
  [0.589, 7.6, -5.9, -41, 0.12, 0.97, 0.14],
  [0.774, 11, -8.7, -40, 0.18, 0.54, 0.3],
]
// Keep a readable broadside at the start of inspection. The second look
// follows the feature in question (top sight, feed, stock or blade).
const turn = (start: Key[], focus: Key, exit: Key): Key[] => [
  start[0],
  start[1],
  focus,
  exit,
]
// Lift from the elbow and show the flat to the free hand. The small
// changes of roll catch the light without turning the wrist inside out.
// Both blades share contact times, with slightly different recovery arcs.
function bladeCheck(olive: boolean): Key[] {
  return [
    [0.054, 18.41, -13.9, -34.34, 0.21, 0.99, 2.44],
    [0.192, 13.42, -7.5, -31.4, 0.675, 1.14, 2.54],
    [0.292, 12.57, -6.21, -31.08, 0.703, 1.18, 2.63],
    [0.411, 11.63, -5.84, -30.72, 0.546, 1.247, 2.84],
    [0.49, 11.31, -5.67, -29.8, 0.406, 1.305, 2.96],
    [0.635, olive ? 10.06 : 10.76, -4.98, -29.12, 0.355, 1.38, 3.09],
    [0.703, 10.81, -5.41, -29.24, 0.38, 1.31, 3.02],
    [
      0.811,
      olive ? 12.49 : 13.63,
      -7.15,
      -31,
      olive ? 0.504 : 0.565,
      1.07,
      2.64,
    ],
    [0.881, 15.1, -9.45, -32.4, 0.48, 0.98, 2.4],
    [0.958, 18.3, -13.1, -33.2, 0.238, 0.93, 2.47],
  ]
}
const inspectionById: Record<string, Key[]> = {
  m16: turn(
    [inspect[0][0], [0.415, 11, -7, -39, 0.04, 1.39, -0.07]],
    [0.635, 9.1, -8, -42, 0.08, 0.93, 0.27],
    [0.811, 11.8, -9, -37, 0.09, 0.44, 0.1],
  ),
  akr12: turn(
    [inspect[0][0], [0.413, 6, -7, -41, 0.13, 1.34, -0.09]],
    [0.635, 9, -8.7, -40, 0.18, 0.99, 0.32],
    [0.81, 12.7, -10, -38, 0.12, 0.47, 0.17],
  ),
  m4: turn(
    [inspect[0][0], [0.4, 6, -7, -39, 0.045, 1.34, -0.13]],
    [0.62, 8.6, -7.5, -42, 0.08, 1.03, 0.23],
    [0.8, 12.2, -10, -37, 0.09, 0.49, 0.075],
  ),
  m4a1: turn(
    [inspect[0][0], [0.42, 12, -6.5, -35, -0.005, 1.48, -0.06]],
    [0.62, 10.5, -8.8, -39, 0.12, 1.04, 0.21],
    [0.806, 12.1, -10, -37, 0.07, 0.49, 0.06],
  ),
  famas: turn(
    inspect[0],
    [0.61, 6, -5.3, -48, -0.06, 1.1, -0.11],
    [0.793, 10.8, -9, -40, 0.03, 0.58, 0.23],
  ),
  galil: turn(
    inspect[0],
    [0.63, 7, -6, -44, -0.08, 0.92, -0.34],
    [0.81, 13, -11, -39, 0.09, 0.52, -0.14],
  ),
  m249: turn(
    inspect[0],
    [0.61, 10, -5, -46, 0.2, 0.89, -0.33],
    [0.81, 11, -9, -44, 0.08, 0.45, 0.085],
  ),
  mp5: turn(
    shortCheck,
    [0.58, 9, -5.1, -42, 0.3, 0.92, -0.33],
    [0.8, 9, -9, -35, 0.18, 0.18, 0.1],
  ),
  ump45: turn(
    shortCheck,
    [0.61, 5, -8.5, -43, -0.05, 0.93, 0.29],
    [0.86, 15, -10, -37, 0.13, 0.27, 0.19],
  ),
  deagle: [
    [0.18, 12, -6.4, -35.5, 0.45, 0.56, -0.21],
    [0.398, 26.65, -4.18, -41, 0.34, 1.14, -0.205],
    [0.535, 26.25, -3.88, -41.7, 0.31, 1.16, -0.16],
    [0.718, 9.7, -2.7, -36, 0.41, 0.82, 0.29],
    [0.845, 10.1, -7, -36, 0.23, 0.36, 0.15],
  ],
  p250: turn(
    inspect[1],
    [0.609, 12.8, -4.5, -35, 0.17, 0.99, -0.07],
    [0.789, 11.6, -6, -36, 0.21, 0.54, 0.25],
  ),
  'knife-t': bladeCheck(true),
  'knife-ct': bladeCheck(false),
  revolver: drumCheck,
  nova: lowSweep,
  spas: turn(
    [lowSweep[0], [0.4, 8, -6, -40, 0.05, 1.4, -0.1]],
    [0.61, 10, -7.6, -43, 0.17, 1.03, 0.26],
    [0.802, 12.1, -10, -38, 0.09, 0.47, 0.15],
  ),
  xm1014: turn(
    lowSweep,
    [0.65, 12, -10, -49, -0.06, 0.87, 0.38],
    [0.83, 14, -9, -41, 0.13, 0.68, 0.06],
  ),
  sawedoff: turn(
    lowSweep,
    [0.61, 6, -6, -39, 0.31, 0.89, -0.34],
    [0.8, 13, -9, -38, 0.41, 0.53, 0.08],
  ),
  awp: [
    scopeCheck[0],
    [0.42, 8, -7, -46, -0.02, 1.38, -0.09],
    ...scopeCheck.slice(2),
  ],
  scout: turn(
    scopeCheck,
    [0.64, 10, -8, -45, 0.03, 0.84, 0.32],
    [0.81, 12, -12, -34, 0.13, 0.11, 0.02],
  ),
  g3sg1: turn(
    scopeCheck,
    [0.6, 8, -6, -44, 0.16, 0.77, -0.32],
    [0.83, 9, -11, -39, 0.1, 0.23, 0.18],
  ),
  mac10: turn(
    shortCheck,
    [0.62, 10, -8, -42, 0.24, 0.93, 0.34],
    [0.8, 11.5, -8, -39, 0.21, 0.45, 0.19],
  ),
  mp7: turn(
    shortCheck,
    [0.57, 5, -6, -40, 0.29, 0.84, -0.32],
    [0.81, 12, -9, -40, 0.15, 0.29, 0.12],
  ),
  p90: [
    shortCheck[0],
    [0.4, 3.8, -6.5, -38, -0.03, 1.36, -0.12],
    ...shortCheck.slice(2),
  ],
}

export function pose(w: Arsenal): Pose {
  const i = w.slot,
    t = w.progress
  const keys = w.adjustingSilencer
    ? silencerCheck
    : w.action === 'inspect'
      ? (inspectionById[w.gun.id] ?? inspect[i])
      : w.action === 'draw'
        ? (drawById[w.gun.id] ?? drawByCategory[w.gun.category] ?? draw[i])
        : w.action === 'slash'
          ? strikes[w.strike]
          : w.action === 'reload'
            ? (reloadById[w.gun.id] ?? reload[i])
            : undefined
  const home = readyPose(w.gun.id) ?? rest[i]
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
