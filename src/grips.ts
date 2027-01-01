import { palmFits } from './grip-contacts'
// Centimetres in weapon space, muzzle on -Z. Wrist centres are shared by both rigs.
export const grips = [
  {
    left: [0, 0, -26.5],
    right: [0, -7, 1.1],
    support: [-5, -2.5, 4.7],
    trigger: [2, -0.6, 5.6],
  },
  {
    left: [1.18, -7.6, 1.74],
    right: [0, -7, 1],
    support: [-5, -2.4, 3.8],
    trigger: [2, -0.6, 5.6],
  },
  {
    left: [0, 0, 0],
    right: [0, 0, 0],
    support: [0, 0, 0],
    trigger: [0, 0, 0],
  },
]

// Camera-space forearm endpoints for the three individual viewmodels. The
// hand anchors above stay shared with the third-person rig; these offsets
// affect on-screen composition only.
export const viewElbows = [
  [
    [2.5, -34, -18],
    [26, -25, -10],
  ],
  [
    [7.5, -26, -12],
    [24, -25, -9],
  ],
  [
    [-24, -23.5, -11],
    [22.6, -25, -10],
  ],
] as const

// Framing and glove roll for our own screen-art models. Palm positions
// come from the sculpt's authored contact points; no donor-specific offsets.
type Offset = readonly [number, number, number]
export interface ViewGripFit {
  right: Offset
  left: Offset
  rightTilt: Offset
  leftTilt: Offset
  rightScale: Offset
  leftScale: Offset
  framing: Offset
  fingerCurl: number
}
const zero: Offset = [0, 0, 0]
const one: Offset = [1, 1, 1]
function framing(frame: Offset, mode: 'long' | 'side' | 'blade' = 'long'): ViewGripFit {
  return {
    right: zero, left: zero,
    rightTilt: mode === 'long' ? [-0.06, 0, -0.015] : zero,
    leftTilt: mode === 'blade' ? zero : [0.02, 0, 0.015],
    rightScale: one, leftScale: one,
    framing: frame,
    fingerCurl: mode === 'blade' ? 0 : 0.035,
  }
}
const long = (z: number) => framing([-1.2, 1.6, z])
const side = (z: number) => framing([-0.45, 1.1, z], 'side')
const blade = () => framing([0, 0.6, -1.2], 'blade')
const profiles: Record<string, ViewGripFit> = {
  ak47: framing([0, 0, 0]),
  usp: side(-1.5),
  'knife-ct': blade(),
  'knife-t': blade(),
  deagle: side(-2),
  p250: side(-1.3),
  dualies: framing([0, 1.9, -1.9], 'side'),
  revolver: side(-2.4),
  famas: long(-5.3),
  m4: long(-4.2),
  m4a1: framing([-2.4, 3.05, -10.5]),
  m16: long(-8.6),
  akr12: long(-6.5),
  galil: long(-4.2),
  awp: long(-8.25),
  scout: long(-6.65),
  g3sg1: long(-7.7),
  sawedoff: long(-2.8),
  nova: long(-4.2),
  xm1014: long(-4.3),
  spas: long(-5.1),
  m249: long(-10),
  mp5: long(-2.8),
  mp7: long(-2.8),
  p90: framing([-3, 2.05, -9.5]),
  mac10: long(-2.8),
  ump45: long(-3.2),
}
for (const [id, [width, rake, depth, , curl]] of Object.entries(palmFits)) {
  const profile = profiles[id]
  profile.rightTilt = [rake, 0, profile.rightTilt[2]]
  profile.rightScale = [width, 1, depth]
  profile.fingerCurl = curl
  if (['usp', 'deagle', 'p250', 'revolver'].includes(id))
    profile.leftScale = [width, 1, depth]
}
export const originalGripFits: Readonly<Record<string, ViewGripFit>> =
  Object.freeze(profiles)
