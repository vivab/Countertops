import { originalGripFits } from './grips'

// Home transforms in camera space. Positions are in centimetres, angles
// in radians. Keep weapon-local attachments fixed while composing the shot.
type Pose = [number, number, number, number, number, number]
type End = readonly [number, number, number]
type Stance = readonly [pose: Pose, support: End, primary: End]

// Converge the weapon axes 10 m down the centre ray. Resolve
// the angles once, after applying each prop's framing offset. This keeps
// long barrels from pointing outwards and short barrels from crossing the
// reticle. Ballistics still use the player's actual camera.
function shoulder(
  id: string,
  x: number,
  y: number,
  z: number,
  roll: number,
): Pose {
  const [dx, dy, dz] = originalGripFits[id].framing
  const forward = 1000 + z + dz
  const yaw = Math.atan2(x + dx, forward)
  const pitch = Math.atan2(-y - dy, Math.hypot(x + dx, forward))
  return [x, y, z, pitch, yaw, roll]
}

const stance: Readonly<Record<string, Stance>> = {
  // Keep the receiver prominent and seat the stock below the lower edge.
  ak47: [
    shoulder('ak47', 18.75, -11.67, -28.65, -0.014),
    [6.8, -33, -18],
    [26.2, -26, -10],
  ],
  akr12: [
    shoulder('akr12', 19.33, -14.05, -24.76, -0.019),
    [4, -35, -18],
    [26, -27, -10],
  ],
  galil: [
    shoulder('galil', 19.18, -12.86, -25.72, -0.016),
    [5.7, -34, -18],
    [25.1, -26, -9.6],
  ],
  famas: [
    shoulder('famas', 18.94, -13.86, -25.61, -0.012),
    [1.6, -33, -16],
    [25.7, -26, -10],
  ],
  m4: [
    shoulder('m4', 19.34, -13.06, -26.13, -0.018),
    [6.3, -33, -18],
    [26.4, -25, -10],
  ],
  m4a1: [
    shoulder('m4a1', 20.44, -14.48, -20.71, -0.014),
    [6, -34, -18],
    [25.8, -26.1, -10],
  ],
  m16: [
    shoulder('m16', 19.52, -14.34, -23, -0.016),
    [6.2, -35, -19],
    [26.2, -26.5, -11],
  ],
  // Larger scopes and the belt feed need extra clearance below the reticle.
  awp: [
    shoulder('awp', 19.66, -14.43, -24.83, -0.011),
    [1.7, -36, -18],
    [27, -27, -9],
  ],
  scout: [
    shoulder('scout', 18.77, -13.23, -24.17, -0.013),
    [3.6, -34, -16],
    [26.5, -27, -10],
  ],
  g3sg1: [
    shoulder('g3sg1', 19.52, -14.01, -24.13, -0.016),
    [3.8, -35, -18],
    [27, -27, -11],
  ],
  m249: [
    shoulder('m249', 19.85, -14.36, -23.32, -0.012),
    [-5.7, -35, -18],
    [28, -29, -11],
  ],
  // The support wrist on a sliding fore-end stays over the same elbow.
  nova: [
    shoulder('nova', 19.21, -12.12, -24.13, -0.015),
    [-0.8, -34, -18],
    [27, -25, -9],
  ],
  spas: [
    shoulder('spas', 19.19, -13.33, -24.49, -0.012),
    [1.6, -35, -17],
    [26.8, -26, -9],
  ],
  xm1014: [
    shoulder('xm1014', 19.24, -12.92, -25.01, -0.011),
    [0.4, -34, -18],
    [26.3, -26, -9],
  ],
  sawedoff: [
    shoulder('sawedoff', 18.36, -11.69, -25.11, -0.022),
    [-0.9, -31, -14],
    [25.2, -25, -8.5],
  ],
  mp5: [
    shoulder('mp5', 18.55, -12.28, -26.12, -0.014),
    [4.4, -33, -17],
    [25.6, -26, -9],
  ],
  mp7: [
    shoulder('mp7', 17.78, -11.89, -26.19, -0.022),
    [0.6, -32, -15],
    [25.3, -24, -9.5],
  ],
  ump45: [
    shoulder('ump45', 18.64, -12.51, -26.12, -0.011),
    [6.1, -34, -17],
    [26.4, -26, -10],
  ],
  mac10: [
    shoulder('mac10', 17.87, -11.65, -27.42, -0.018),
    [2.2, -32, -16],
    [25.7, -25, -9],
  ],
  p90: [
    shoulder('p90', 20.45, -13.6, -22.16, -0.016),
    [1.6, -34, -15],
    [26.8, -26, -10],
  ],
  // The two hands converge under a single sidearm. The paired pistols
  // have separate action pivots and require a centred parent transform.
  usp: [
    shoulder('usp', 16.42, -7.76, -34.69, -0.016),
    [6.1, -26, -11.7],
    [24.9, -25, -9.6],
  ],
  deagle: [
    shoulder('deagle', 15.72, -8.25, -35.05, -0.022),
    [7.9, -27, -12],
    [25.6, -25, -10],
  ],
  p250: [
    shoulder('p250', 14.78, -7.35, -32.62, -0.019),
    [7.1, -25, -12],
    [24.3, -25, -8.7],
  ],
  revolver: [
    shoulder('revolver', 16.26, -7.73, -34.28, -0.022),
    [7.3, -26, -11.3],
    [25.2, -25, -9.7],
  ],
  dualies: [
    [0, -8.47, -34.51, 0, 0, 0],
    [-24.3, -25, -10],
    [24.3, -25, -10],
  ],
}

export function readyPose(id: string): Pose | undefined {
  return stance[id]?.[0]
}

export function viewElbow(id: string, left: boolean): End | undefined {
  return stance[id]?.[left ? 1 : 2]
}
