import { Sculpt, type Palette, type Point } from './sculpt'
import { sweptStock } from './shotguns'
import type { HeldArtProp } from './view-skins'

// Wrist animation follows this contact in the moving lever's local frame.
export const boltKnob: Point = [-5.19, 0.28, 1.01]

const palettes: Record<string, Palette> = {
  awp: {
    shell: 0x30353a,
    dark: 0x191b1d,
    metal: 0x7d848a,
    trim: 0x536343,
    lens: 0x182b28,
  },
  scout: {
    shell: 0x505659,
    dark: 0x202323,
    metal: 0x949692,
    trim: 0x93593a,
    lens: 0x193847,
  },
  g3sg1: {
    shell: 0x3e464c,
    dark: 0x1b2022,
    metal: 0x7e8183,
    trim: 0x384043,
    lens: 0x3d2923,
  },
}

function glass(c: Sculpt, id: string) {
  const small = id === 'scout',
    big = id === 'awp'
  const y = small ? 5.34 : big ? 6.76 : 6.14,
    r = small ? 1.95 : big ? 3.58 : 2.61
  const shoulder = small ? -15 : big ? -21 : -16,
    eye = small ? -7 : big ? 4.21 : 1
  const rear = small ? 1.71 : big ? 2.54 : 2.25
  const tip = shoulder - (small ? 7 : big ? 13 : 8)
  const turret = (eye + shoulder) * 0.5
  c.turned('dark', y, [
    [tip, r - 0.11],
    [tip + 0.31, r + 0.06],
    [shoulder - 5, r + 0.06],
    [shoulder - 4.11, r - 0.28],
    [shoulder - 1, 1.56],
    [shoulder, 1.31],
    [eye - 6, 1.31],
    [eye - 4.71, rear - 0.16],
    [eye - 2.04, rear],
    [eye, rear - 0.04],
  ])
  for (const z of [tip + 0.72, tip + 1.23, shoulder - 5.31])
    c.tube('shell', [0, y, z], r + 0.157, 0.25, 'z', 24)
  for (const z of [shoulder + 0.88, eye - 6.46]) {
    c.profile(
      'shell',
      [
        [z - 1.6, 2.4],
        [z - 1.18, y - 0.97],
        [z + 1.18, y - 0.97],
        [z + 1.42, 2.37],
      ],
      3.23,
      0,
      0.139,
    )
    c.tube('shell', [0, y, z], 1.74, 2.19, 'z', 20)
    for (const s of [-1, 1]) {
      c.tube('metal', [s * 1.64, y, z], 0.41, 0.63, 'x')
      c.tube('dark', [s * 1.73, 3.54, z], 0.49, 0.62, 'x')
    }
  }
  c.tube('shell', [0, y, turret], 1.79, 3.12, 'z', 20)
  if (!small) {
    c.tube('dark', [0, y, turret], 1.27, 5.79, 'x', 18)
    c.tube('shell', [-2.85, y, turret], 1.43, 0.57, 'x', 18)
    c.tube('dark', [-3.14, y, turret], 1.22, 0.19, 'x', 18)
    c.tube('dark', [0, y + 1.74, turret], 1.47, 2.41, 'y', 22)
    c.tube('metal', [0, y + 2.42, turret], 1.55, 0.16, 'y', 22)
    c.tube('shell', [0, y + 2.86, turret], 1.61, 0.62, 'y', 22)
    for (let i = 0; i < 18; i++) {
      const a = (i / 9) * Math.PI
      c.block(
        'metal',
        [1.48 * Math.sin(a), y + 2.05, turret + 1.48 * Math.cos(a)],
        [0.087, i % 3 ? 0.21 : 0.44, 0.087],
        0,
        0,
      )
    }
  }
  // Focus collar with axial grip ribs, retaining rings and a convex lens.
  for (let i = 0; i < 24; i++) {
    const a = (2 * Math.PI * i) / 24
    c.tube(
      'shell',
      [Math.sin(a) * rear, y + Math.cos(a) * rear, eye - 2.5],
      0.097,
      1.17,
      'z',
    )
  }
  c.turned('shell', y, [
    [eye - 1.63, rear],
    [eye - 1.41, rear + 0.19],
    [eye - 0.71, rear + 0.19],
    [eye + 0.21, rear - 0.08],
  ])
  c.ring('dark', [0, y, eye + 0.23], rear - 0.21, 0.19)
  c.turned('lens', y, [
    [eye + 0.23, rear - 0.43],
    [eye + 0.34, rear - 0.48],
    [eye + 0.47, (rear - 0.49) * 0.63],
    [eye + 0.53, 0.04],
  ])
  c.ring('metal', [0, y, eye + 0.29], rear - 0.46, 0.041)
  if (big) {
    c.tube('dark', [0, y, tip + 2.08], r + 0.35, 0.69, 'z', 28)
    c.wire('shell', 0.29, [
      [0, y + rear, eye - 3.98],
      [-1.61, y + rear + 0.42, eye - 3.91],
      [-2.34, y + rear + 0.6, eye - 3.96],
    ])
  }
}

function chassis(c: Sculpt) {
  c.pierced(
    'trim',
    [
      [-42, -0.22],
      [-13.06, 0.45],
      [1, 1.1],
      [9.3, 0.96],
      [12.16, 1.63],
      [22, 1.63],
      [22.6, -7.46],
      [19.42, -7.77],
      [4.83, -11.08],
      [1.47, -11.31],
      [-1.12, -4.88],
      [-1.6, -2.36],
      [-11.74, -2.61],
      [-41.37, -2.32],
    ],
    [
      [
        [2.47, -1.33],
        [4.06, -0.68],
        [10.23, -1.15],
        [11.28, -2.77],
        [10.66, -4.71],
        [5.41, -6.27],
        [3.68, -5.22],
      ],
    ],
    3.42,
    0,
    0.37,
  )
  c.swell(
    'trim',
    [
      [-46, 1.39, 0.69, -1.04],
      [-44, 2.14, 1.42, -1.19],
      [-31, 2.41, 1.72, -1.16],
      [-16, 2.46, 1.71, -1.11],
      [-6, 2.21, 1.36, -0.81],
    ],
    0.56,
  )
  c.swell(
    'trim',
    [
      [9, 1.84, 0.85, 1.18],
      [10.63, 2.04, 1.55, 1.54],
      [19.86, 2.1, 1.63, 1.52],
      [21.15, 1.98, 1.3, 1.45],
    ],
    0.71,
  )
  c.swell(
    'dark',
    [
      [21.8, 2.23, 4.87, -2.91],
      [22.4, 2.27, 5.06, -3.04],
      [24, 2.22, 5.13, -3.05],
      [24.6, 2.01, 4.81, -3.07],
    ],
    0.62,
  )
  c.swell(
    'shell',
    [
      [20.27, 1.96, 4.31, -2.62],
      [21.98, 2.1, 4.86, -2.98],
    ],
    0.68,
  )
  for (const s of [-1, 1]) {
    for (const [z, y] of [
      [6.94, -8.25],
      [16.91, -4.84],
      [12.56, -1.06],
      [1.84, -1.33],
    ]) {
      c.tube('dark', [s * 2.08, y, z], 0.41, 0.22, 'x')
      c.tube('metal', [s * 2.22, y, z], 0.19, 0.071, 'x')
    }
    c.wire('shell', 0.11, [
      [s * 2.1, -0.28, 12.41],
      [s * 2.17, -0.28, 16.3],
      [s * 2.11, -0.39, 19.73],
    ])
    for (const z of [-38, -32, -26, -20]) {
      c.profile(
        'dark',
        [
          [z, -1.81],
          [z + 0.51, -0.47],
          [z + 3.89, -0.47],
          [z + 3.16, -1.81],
        ],
        0.087,
        s * 2.39,
      )
    }
    c.tube('dark', [s * 1.94, -2.74, -42], 0.52, 17)
    c.tube('shell', [s * 1.94, -2.74, -49.98], 0.78, 1.41)
    c.tube('metal', [s * 1.94, -2.74, -35.61], 0.68, 1.02)
  }
  c.pierced(
    'shell',
    [
      [-72, 2.26],
      [-64, 2.21],
      [-64, -0.64],
      [-72, -0.66],
    ],
    [
      [
        [-71, 0.01],
        [-69.68, 0.04],
        [-69.31, 1.39],
        [-70.63, 1.36],
      ],
      [
        [-68, 0.01],
        [-66.81, 0.04],
        [-66.25, 1.39],
        [-67.56, 1.36],
      ],
    ],
    3.12,
    0,
    0.12,
  )
}
function selfLoader(c: Sculpt) {
  c.swell(
    'trim',
    [
      [1.65, 1.63, 1.74, 0.34],
      [5.16, 1.89, 2.01, 0.22],
      [9.12, 1.98, 2.73, -0.37],
      [22, 2.48, 4.61, -2.01],
      [25, 2.42, 4.87, -2.32],
    ],
    0.79,
  )
  c.swell(
    'dark',
    [
      [24, 2.43, 4.94, -2.35],
      [25.54, 2.59, 5.18, -2.35],
      [26.37, 2.47, 4.99, -2.43],
    ],
    0.71,
  )
  c.swell(
    'dark',
    [
      [6.73, 1.54, 0.68, 2.23],
      [8.46, 1.92, 1.41, 2.21],
      [16, 2.04, 1.32, 2.31],
      [18.54, 1.77, 0.67, 2.03],
    ],
    0.69,
  )
  c.swell(
    'shell',
    [
      [-20, 1.66, 1.52, -0.41],
      [-16.1, 2.14, 1.89, -0.51],
      [2.67, 2.04, 1.69, -0.38],
      [4, 1.74, 1.46, -0.21],
    ],
    0.53,
  )
  c.swell(
    'trim',
    [
      [-48, 1.43, 1.51, -0.27],
      [-44, 1.74, 1.95, -0.31],
      [-21.45, 2.46, 2.49, -0.13],
      [-17.63, 2.14, 2.34, -0.16],
    ],
    0.76,
  )
  for (const s of [-1, 1])
    for (let i = 0; i < 8; i++) {
      const z = -43.7 + 3.1 * i
      c.profile(
        'dark',
        [
          [z, -0.84],
          [z + 0.38, 0.5],
          [z + 2.32, 0.5],
          [z + 1.93, -0.84],
        ],
        0.126,
        s * (1.79 + i * 0.089),
      )
    }
  c.turned('shell', 2.03, [
    [-53, 0.76],
    [-49, 0.96],
    [-21, 1.19],
    [-17, 1.36],
  ])
  c.tube('shell', [0, 1.09, -52], 1.31, 2.12)
  c.ring('shell', [0, 4.29, -52], 1.03, 0.22)
  c.tube('dark', [0, 2.96, -52], 0.63, 1.71, 'y')
  c.turned('dark', 0.88, [
    [-65, 1.24],
    [-59, 1.24],
    [-58, 0.84],
  ])
  const grip = new Sculpt(c.palette)
  grip.swell(
    'dark',
    [
      [1, 1.55, 2.16, 0.45],
      [4, 1.89, 2.31, 0.27],
      [8, 1.72, 2.41, 1.47],
      [12.47, 1.97, 2.61, 2.66],
    ],
    0.75,
  )
  c.append(grip, Math.PI / 2)
}

export function marksman(id: string): HeldArtProp {
  const p = palettes[id],
    scout = id === 'scout',
    big = id === 'awp'
  const c = new Sculpt(p, scout),
    bolt = new Sculpt(p),
    m = new Sculpt(p)
  if (big) {
    chassis(c)
    c.swell(
      'trim',
      [
        [10.8, 1.79, 2.08, -4.35],
        [12.25, 1.96, 2.78, -4.43],
        [20.65, 2.01, 2.82, -4.39],
        [21.53, 1.91, 2.69, -4.34],
      ],
      0.45,
    )
    for (const side of [-1, 1]) {
      c.block('dark', [side * 2.07, -1.14, 15.87], [0.16, 0.12, 10.03], 0, 0)
      c.block(
        'shell',
        [side * 2.14, -1.12, 10.96],
        [0.18, 5.14, 0.54],
        0,
        0.088,
      )
      c.tube('dark', [side * 2.06, 1.5, 17.33], 0.55, 0.21, 'x')
    }
  } else if (scout) {
    sweptStock(c, 25)
    c.swell(
      'trim',
      [
        [-38, 1.24, 0.81, -0.83],
        [-36.31, 1.65, 1.28, -1.08],
        [-18.6, 2.1, 1.64, -1.16],
        [-7, 2.23, 1.61, -0.94],
        [0.6, 1.91, 1.72, -0.48],
      ],
      0.84,
    )
    for (const s of [-1, 1])
      c.wire('dark', 0.076, [
        [s * 1.68, -0.91, -35],
        [s * 1.96, -1.23, -26],
        [s * 2.11, -1, -18],
      ])
    c.turned('shell', 0.88, [
      [-61, 0.82],
      [-60.42, 0.96],
      [-59, 0.89],
    ])
    c.swell(
      'dark',
      [
        [-24, 1.48, 0.57, 2.42],
        [-12, 1.55, 0.71, 2.29],
        [-1.4, 1.33, 0.73, 2.21],
      ],
      0.51,
    )
  } else selfLoader(c)
  const nose = big ? -72 : scout ? -61 : -65
  c.turned('shell', 0.88, [
    [big ? -64.28 : nose, big ? 1.16 : 0.76],
    [-32, big ? 1.32 : 0.98],
    [-17, 1.58],
  ])
  c.turned('shell', 1.3, [
    [-21, 1.53],
    [-16, 1.87],
    [0.65, 1.87],
    [2.14, 1.68],
    [3.41, 1.14],
  ])
  c.tube('dark', [0, 1.29, 3.1], 1.28, 0.97)
  c.tube('metal', [0, 1.29, 3.62], 0.74, 0.17)
  c.wire('dark', 0.34, [
    [0, -1.91, -7.45],
    [0, -4.3, -6.21],
    [0, -5.02, -4.67],
    [0, -5.12, -1.73],
    [0, -2.39, -0.07],
  ])
  c.wire('metal', 0.26, [
    [0, -1.39, -3.05],
    [0, -3.22, -2.98],
    [0, -4.09, -3.76],
  ])
  for (const s of [-1, 1]) {
    c.profile(
      'dark',
      [
        [-15, 0.61],
        [-14.28, 1.92],
        [-4.53, 1.88],
        [-3.89, 0.38],
      ],
      0.21,
      s * 1.83,
    )
    bolt.tube('metal', [s * 1.72, 1.19, -11], 0.51, 7.23)
    for (const z of [-14.14, -6.24, -1.01]) {
      c.tube('shell', [s * 2.13, -1.18, z], 0.39, 0.26, 'x')
      c.tube('metal', [s * 2.28, -1.18, z], 0.17, 0.07, 'x')
    }
  }
  if (big || scout) {
    bolt.wire('shell', 0.46, [
      [-1.02, 1.68, -0.71],
      [-2.54, 1.86, -0.58],
      [-4.22, 0.48, 0.41],
      [-5.21, 0.19, 1.03],
    ])
    bolt.globe('dark', boltKnob, big ? 1.1 : 0.88)
  } else bolt.tube('shell', [-1.72, 2.13, -33], 0.68, 3.43, 'x')
  glass(c, id)
  const length = scout ? 3.88 : big ? 6.42 : 11
  m.swell(
    'dark',
    [
      [-13.93, 1.49, length / 2, -length / 2],
      [-13.47, 1.76, length / 2, -length / 2],
      [-7.44, 1.76, length / 2, -length / 2],
      [-7.02, 1.5, length / 2, -length / 2],
    ],
    0.33,
  )
  m.block('shell', [0, -length, -10.51], [3.95, 0.49, 7.58], 0, 0.16)
  for (let i = 0; i < 3; i++)
    m.block(
      'shell',
      [0, -length / 2, -12.56 + 2.11 * i],
      [3.74, length * 0.82, 0.33],
      0,
      0.083,
    )
  const body = c.finish(id),
    mag = m.finish('mag')
  mag.position.y = -1.98
  body.add(mag, bolt.finish('bolt'))
  const primary: Point = scout ? [0, -2.4, 5] : [0, -6.81, 1.27]
  return {
    body,
    muzzle: [0, 0.88, nose],
    primary,
    support: [0, scout ? -0.22 : -0.37, scout ? -25 : big ? -32.4 : -29.77],
    magContact: [0, -length * 0.63, -10.5],
    stockGrip: scout,
  }
}
