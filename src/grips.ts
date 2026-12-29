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
