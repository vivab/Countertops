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
    support: [0, 0, 4],
    trigger: [2.5, 0.4, 3.2],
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
    [27, -24, -10],
  ],
] as const

// Individual first-person *art* poses for the downloaded meshes. Values are
// offsets from the original screen rig's hand anchors, not real equipment
// measurements. The mesh remains a visual object; gameplay uses its catalog.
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
const longFrame: Offset = [-1.6, 2.1, -4.2]
const compactFrame: Offset = [-0.9, 1.5, -2.8]
const sideFrame: Offset = [-0.45, 1.1, -1.35]
const support = (
  right: Offset,
  left: Offset,
  pitch: number,
  leftWidth = 1,
  leftHeight = 1,
  frame = longFrame,
  rightWidth = 1,
): ViewGripFit => ({
  right,
  left,
  rightTilt: [pitch, 0.025, -0.03],
  leftTilt: [0.02, 0.025, 0.025],
  rightScale: [rightWidth, 1, 0.98],
  leftScale: [leftWidth, leftHeight, 0.98],
  framing: frame,
  fingerCurl: 0.075,
})
const side = (
  right: Offset,
  pitch: number,
  frame = sideFrame,
  rightWidth = 1,
  left: Offset = zero,
): ViewGripFit => ({
  right,
  left,
  rightTilt: [pitch, 0.02, -0.025],
  leftTilt: [0.02, 0.025, 0.015],
  rightScale: [rightWidth, 0.98, 0.99],
  leftScale: [0.93, 0.96, 0.96],
  framing: frame,
  fingerCurl: 0.065,
})
const blade = (right: Offset, frame: Offset): ViewGripFit => ({
  right,
  left: zero,
  rightTilt: [0, 0, 0],
  leftTilt: zero,
  rightScale: [0.97, 0.99, 0.97],
  leftScale: one,
  framing: frame,
  fingerCurl: 0,
})
export const downloadedGripFits: Readonly<Record<string, ViewGripFit>> =
  Object.freeze({
    ak47: support([0, -0.55, -1.4], [0, 0.85, 1.1], -0.13, 0.96, 1),
    usp: side([0, -0.15, 0.35], -0.06, [-0.45, 1.45, -2.3], 0.97, [-0.55, 0.35, -0.2]),
    'knife-ct': blade([0.06, 0, -0.22], [0, 0.6, -1.2]),
    'knife-t': blade([0.04, 0.02, -0.28], [0, 0.6, -1.2]),
    deagle: side([0, -0.52, 0.35], -0.1, sideFrame, 1.02),
    p250: side(
      [0, -3.15, -1.75],
      -0.16,
      [-0.6, 2.4, -1.1],
      0.94,
      [0.15, -0.35, -0.3],
    ),
    dualies: side([0, -2.75, -1.3], -0.14, [0, 1.9, -1.9], 0.96),
    revolver: side([0, -0.55, 0.85], -0.12, sideFrame, 0.98),
    famas: support(
      [0, -0.75, 6.2],
      [0, -0.18, 2.8],
      -0.1,
      0.98,
      0.96,
      [-2, 2.45, -5.7],
    ),
    m4: support([0, -0.45, -1.95], [0, 0.9, 1.3], -0.14, 0.99, 1),
    m4a1: {
      ...support([0, -2.05, 0.2], [0, 2.85, 0.7], -0.19, 1.04, 1.01,
        [-2.4, 3.05, -12.4], 1.01),
      rightScale: [1.01, 1.10, 0.99],
    },
    akr12: support([0, -0.75, -1.55], [0, 0.65, 0.3], -0.13, 1.02, 1),
    galil: support([0, -0.4, -1.1], [0, 0.45, 0.8], -0.16, 1.02, 1),
    awp: support(
      [0, -1.3, -1.45],
      [0, 1.5, -0.35],
      -0.12,
      0.94,
      0.96,
      [-2.25, 2.45, -8.25],
    ),
    scout: support(
      [0, -1.55, -3.65],
      [0, -2.7, -5.8],
      -0.14,
      0.89,
      0.92,
      [-1.8, 2.6, -6.65],
    ),
    g3sg1: support(
      [0, -0.85, -0.8],
      [0, -1.05, 3.8],
      -0.15,
      0.93,
      0.95,
      [-2.2, 2.35, -7.7],
    ),
    sawedoff: support(
      [0, -0.3, 1.0],
      [0, -1.0, 2.2],
      -0.11,
      0.94,
      0.94,
      compactFrame,
    ),
    nova: support(
      [0, -0.25, -4.6],
      [0.35, -1.35, -1.9],
      -0.18,
      0.95,
      0.93,
      longFrame,
      0.94,
    ),
    xm1014: support([0, -0.8, -1.4], [0, -1.2, 4.7], -0.15, 0.93, 0.94),
    spas: support([0, -0.7, -1.4], [0, 0.7, 1.4], -0.16, 1.04, 1),
    m249: support(
      [0, -1.0, -2.5],
      [0, -1.5, 12.5],
      -0.17,
      0.97,
      0.94,
      [-2.3, 2.65, -10.0],
    ),
    mp5: support(
      [0, -2.2, 0.25],
      [0.5, 1.8, 0.4],
      -0.25,
      1.0,
      0.99,
      compactFrame,
    ),
    mp7: support(
      [0, -0.45, -0.8],
      [0, -0.45, 1.15],
      -0.14,
      0.94,
      0.93,
      compactFrame,
    ),
    p90: support(
      [0, -0.65, 3.6],
      [0, 0.25, 2.6],
      -0.09,
      0.99,
      0.97,
      [-3.0, 2.05, -13.1],
    ),
    mac10: support(
      [0, -0.2, -1.4],
      [0, -1.45, 2.65],
      -0.07,
      0.82,
      0.89,
      compactFrame,
      0.93,
    ),
    ump45: support(
      [0, -0.55, -1.7],
      [0, -0.35, 1.3],
      -0.14,
      0.97,
      0.96,
      compactFrame,
    ),
  })
