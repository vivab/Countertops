import { Sculpt, type Palette, type Point, type Section } from './sculpt'
import type { HeldArtProp } from './view-skins'

const palettes: Record<string, Palette> = {
  sawedoff: {
    shell: 0x34383b,
    dark: 0x151719,
    metal: 0x969187,
    trim: 0x874122,
    lens: 0xb78338,
  },
  nova: {
    shell: 0x374451,
    dark: 0x181b1e,
    metal: 0xaab4b8,
    trim: 0x754726,
    lens: 0xe4b33f,
  },
  xm1014: {
    shell: 0x857867,
    dark: 0x25282a,
    metal: 0x9b9891,
    trim: 0x383c3b,
    lens: 0xffae56,
  },
  spas: {
    shell: 0x48494c,
    dark: 0x181b1a,
    metal: 0x767d80,
    trim: 0x353639,
    lens: 0xf2db9b,
  },
}

// The right glove wraps the narrow spine centred at (0,-2.4,5).
// Above it the comb flows continuously out of the curved action housing.
export function sweptStock(c: Sculpt, end: number, short = false) {
  const wrist: Section[] = [
    [-0.4, 1.77, 1.53, -0.42],
    [0.5, 1.96, 2, -0.37],
    [1.5, 1.84, 1.94, -0.71],
    [2.4, 1.74, 1.74, -1.23],
    [3.6, 1.63, 1.64, -1.92],
    [5.3, 1.58, 1.57, -2.51],
    [7.6, 1.61, 1.65, -2.97],
    [9, 1.66, 1.84, -3.15],
  ]
  if (short) {
    c.swell('trim', [
      ...wrist,
      [end - 2.6, 1.84, 2.1, -3.57],
      [end - 0.86, 1.64, 1.97, -4.18],
      [end - 0.21, 1.37, 1.56, -4.51],
      [end, 0.91, 1.13, -4.6],
    ])
    c.tube('metal', [0, -4.59, end], 0.48, 0.19)
    return
  }
  c.swell(
    'trim',
    [
      ...wrist,
      [10, 1.76, 2.15, -3.15],
      [11.3, 1.89, 3.1, -2.77],
      [12.6, 2.05, 3.71, -2.56],
      [end - 5, 2.17, 4.59, -2.82],
      [end - 0.54, 2.1, 5.08, -3.13],
      [end, 2.05, 5.09, -3.14],
    ],
    0.82,
    24,
  )
  c.swell(
    'metal',
    [
      [end - 0.12, 2.1, 5.12, -3.13],
      [end + 0.24, 2.1, 5.12, -3.13],
    ],
    0.78,
  )
  c.swell(
    'dark',
    [
      [end + 0.21, 2.1, 5.12, -3.13],
      [end + 1.15, 2.08, 5.05, -3.17],
      [end + 1.56, 1.95, 4.84, -3.16],
    ],
    0.76,
  )
  for (const s of [-1, 1]) {
    c.wire('dark', 0.059, [
      [1.88 * s, -2.18, 11],
      [2.12 * s, -1.72, end - 5],
      [2.08 * s, -1.62, end - 0.61],
    ])
    c.tube('dark', [s * 2.08, -3.45, end - 3], 0.48, 0.26, 'x')
    c.tube('metal', [s * 2.19, -3.45, end - 3], 0.29, 0.13, 'x')
  }
}
function guard(c: Sculpt) {
  c.wire(
    'dark',
    0.32,
    [
      [0, -1.56, -6.18],
      [0, -3.02, -5.37],
      [0, -4.43, -4.52],
      [0, -4.94, -2.51],
      [0, -4.76, 0.17],
      [0, -3.57, 1.44],
      [0, -2.19, 1.84],
    ],
    10,
  )
  c.wire('metal', 0.26, [
    [0, -1.6, -1.4],
    [0, -2, -1.88],
    [0, -3.04, -1.86],
    [0, -3.84, -2.76],
  ])
}
function notch(c: Sculpt, z: number, high: number) {
  c.ring('dark', [0, high, z], 0.81, 0.22)
  for (const sign of [-1, 1]) {
    c.profile(
      'shell',
      [
        [z - 1.6, 2.38],
        [z - 0.76, high + 0.58],
        [z + 0.22, high + 0.41],
        [z + 0.79, 2.24],
      ],
      0.39,
      sign * 1.29,
      0.11,
    )
    c.tube('metal', [1.27 * sign, high - 0.62, z - 0.31], 0.34, 0.83, 'x')
  }
}

// A single batched hull, rim and cap. Origin at the rear face so the same
// prop can be seated in either moving barrel or passed by the support palm.
function cartridge(p: Palette, name: string) {
  const part = new Sculpt({ ...p, shell: 0xa1281e, metal: 0xe6b35c })
  part.turned('shell', 0, [
    [-5.26, 0.75],
    [-5.17, 0.87],
    [-1.11, 0.87],
  ])
  part.turned('metal', 0, [
    [-1.17, 0.89],
    [-0.34, 0.9],
    [-0.23, 0.99],
    [-0.09, 0.98],
  ])
  part.tube('shell', [0, 0, -0.08], 0.39, 0.04, 'z', 14)
  part.tube('metal', [0, 0, -0.05], 0.29, 0.061, 'z', 14)
  return part.finish(name)
}

function cutDown(p: Palette): HeldArtProp {
  const c = new Sculpt(p, true),
    front = new Sculpt(p, true)
  sweptStock(c, 14.4, true)
  guard(c)
  c.swell(
    'metal',
    [
      [-10.6, 2.69, 1.08, -0.85],
      [-9.87, 2.72, 1.35, -0.84],
      [-7.83, 2.72, 1.67, -0.51],
      [-7, 2.63, 2.25, 0.04],
      [-3.12, 2.26, 2.11, -0.11],
      [0.71, 1.81, 1.94, -0.33],
    ],
    0.68,
  )
  for (const s of [-1, 1]) {
    c.profile(
      'shell',
      [
        [-6.82, 1.47],
        [-4.15, 1.34],
        [-2.35, 0.37],
        [-2.26, -0.77],
        [-4, -1.32],
        [-7.13, -1.37],
      ],
      0.16,
      2.39 * s,
      0.13,
    )
    for (const z of [-8.67, -5.34, -3.72]) {
      const x = (z < -8 ? 2.74 : 2.55) * s
      c.tube('metal', [x, -0.69, z], z < -8 ? 0.72 : 0.32, 0.33, 'x', 18)
      c.block('dark', [x + 0.18 * s, -0.69, z], [0.04, 0.105, 0.52], 0.62, 0)
    }
    for (let i = 0; i < 3; i++)
      c.wire(
        'metal',
        0.052,
        [
          [2.57 * s, -0.65 + i * 0.45, -6.43],
          [2.63 * s, -0.33 + i * 0.36, -5],
          [2.57 * s, -0.66 + i * 0.43, -3.74],
        ],
        5,
      )
    front.tube('shell', [s * 1.31, 0.91, -21.65], 1.29, 28.76, 'z', 28)
    front.tube('dark', [s * 1.31, 0.91, -36.04], 1.07, 0.06, 'z', 24)
    front.tube('metal', [s * 1.31, 0.91, -7.2], 1.28, 0.27, 'z', 24)
    front.tube('dark', [s * 1.31, 0.91, -7.057], 1.08, 0.039, 'z', 24)
  }
  front.swell(
    'trim',
    [
      [-26.5, 1.29, 0.53, -0.99],
      [-25.65, 2.04, 0.92, -0.94],
      [-22.54, 2.28, 1.28, -0.85],
      [-12.6, 2.39, 1.36, -0.87],
      [-10.3, 2.21, 1.22, -0.92],
    ],
    0.79,
  )
  front.swell(
    'shell',
    [
      [-35.9, 0.37, 0.09, 1.99],
      [-10, 0.59, 0.19, 2.16],
      [-7.48, 0.51, 0.21, 2.13],
    ],
    0.58,
  )
  front.globe('lens', [0, 2.18, -34.65], 0.22)
  c.profile(
    'shell',
    [
      [-5.21, 1.76],
      [-3.83, 2.33],
      [1.81, 1.94],
      [2.26, 1.38],
      [-3.13, 1.43],
    ],
    0.82,
  )
  c.tube('metal', [0, 2.19, -3.26], 0.64, 0.42, 'y')
  const body = c.finish('sawedoff'),
    hinge = front.finish('barrels')
  for (const side of [-1, 1]) {
    const shell = cartridge(p, side < 0 ? 'shell-left' : 'shell-right')
    shell.position.set(side * 1.31, 0.91, -6.86)
    hinge.add(shell)
  }
  hinge.position.set(0, -1.4, -9.6)
  for (const mesh of hinge.children) mesh.position.sub(hinge.position)
  body.add(hinge)
  return {
    body,
    muzzle: [0, 0.9, -36.1],
    support: [0, -0.04, -19.9],
    primary: [0, -2.4, 5],
    stockGrip: true,
  }
}

export function shotgun(id: string): HeldArtProp {
  const p = palettes[id]
  if (id === 'sawedoff') return cutDown(p)
  const nova = id === 'nova',
    spas = id === 'spas',
    xm = id === 'xm1014'
  const c = new Sculpt(p, nova),
    fore = new Sculpt(p, nova),
    bolt = new Sculpt(p)
  const nose = nova ? -65 : spas ? -52 : -57
  const w = nova ? 1.98 : spas ? 2.49 : 2.19
  sweptStock(c, nova ? 28 : spas ? 21 : 24)
  guard(c)
  // One curved receiver, with an angled shoulder fading into the stock.
  c.swell(
    'shell',
    [
      [-19.82, w * 0.82, 1.96, -0.11],
      [-18.94, w, 2.4, -0.01],
      [-16, w, 2.72, 0],
      [-6, w, 2.7, 0.02],
      [-3, w, 2.58, 0.04],
      [-0.64, 1.98, 2.23, -0.04],
      [1.55, 1.89, 1.81, -0.35],
      [2.31, 1.67, 1.28, -0.88],
    ],
    nova ? 0.69 : spas ? 0.45 : 0.54,
    24,
  )
  for (const sign of [-1, 1]) {
    c.profile(
      'dark',
      [
        [-15.72, 0.34],
        [-14.6, 1.39],
        [-8.26, 1.38],
        [-6.78, 0.74],
        [-6.69, -0.38],
        [-14.9, -0.47],
      ],
      0.16,
      sign * w,
      0.065,
    )
    bolt.profile(
      'metal',
      [
        [-15.11, 0.41],
        [-14.44, 1.18],
        [-10.38, 1.17],
        [-10.22, -0.21],
        [-14.62, -0.23],
      ],
      0.08,
      sign * (w + 0.15),
      0.048,
    )
    for (const z of [-16.86, -5.4, -2.4]) {
      c.tube('dark', [sign * w, -0.88, z], 0.35, 0.17, 'x', 16)
      c.tube('metal', [sign * (w + 0.09), -0.88, z], 0.19, 0.09, 'x')
    }
    c.wire(nova ? 'metal' : 'dark', 0.046, [
      [w * sign, -1.11, -14.92],
      [w * sign, -1.15, -8.12],
      [w * sign, -0.85, -6.66],
    ])
  }
  bolt.tube('dark', [-w - 0.8, 0.43, -10.9], 0.33, 1.58, 'x')
  bolt.tube('shell', [-w - 1.65, 0.43, -10.9], 0.61, 0.62, 'x', 16)
  c.turned('shell', 0.94, [
    [nose, 1.12],
    [nose + 0.27, 1.18],
    [nose + 1.4, 1.14],
    [nose + 2, 1.06],
    [-23, 1.22],
    [-19, 1.34],
  ])
  c.tube('dark', [0, 0.94, nose - 0.02], 0.91, 0.099, 'z', 24)
  const tubeStart = nose + (nova ? 18 : spas ? 6 : 3.47)
  c.turned('dark', -1.64, [
    [tubeStart, 1.06],
    [tubeStart + 0.37, 1.26],
    [tubeStart + 1.7, 1.26],
    [tubeStart + 2.01, 1.08],
    [-18.4, 1.14],
  ])
  for (const z of [tubeStart + 2, -19.55]) {
    c.swell(
      'shell',
      [
        [z - 0.54, 1.29, 2.48, -0.3],
        [z - 0.33, 1.45, 2.66, -0.3],
        [z + 0.43, 1.45, 2.66, -0.3],
        [z + 0.58, 1.36, 2.55, -0.3],
      ],
      0.8,
    )
  }
  const front = spas ? -36.4 : xm ? -42 : -39
  if (nova) {
    // Slender vented rib above the exposed barrel and a wooden pump.
    c.swell(
      'shell',
      [
        [nose + 0.32, 0.42, 0.12, 2.34],
        [-21, 0.62, 0.18, 2.42],
        [-14, 0.64, 0.18, 2.52],
      ],
      0.41,
    )
    for (let z = nose + 1.4; z < -19; z += 4.24)
      c.tube('shell', [0, 2.12, z], 0.37, 0.68, 'y')
    c.globe('lens', [0, 2.65, nose + 1.46], 0.23)
    fore.swell(
      'trim',
      [
        [front, 1.51, 1.14, -1.54],
        [front + 1.27, 2.05, 1.55, -1.52],
        [-35, 2.31, 1.84, -1.43],
        [-25, 2.24, 1.82, -1.53],
        [-23.66, 1.87, 1.53, -1.62],
      ],
      0.88,
    )
    for (let i = 0; i < 9; i++) {
      const z = front + 3.46 + i * 1.24
      fore.swell(
        'trim',
        [
          [z - 0.45, 2.24, 1.83, -1.49],
          [z, 2.47, 1.96, -1.49],
          [z + 0.49, 2.25, 1.83, -1.49],
        ],
        0.84,
      )
    }
  } else {
    if (spas) {
      // A stamped, folded cover with open vents and skeleton bridge.
      const cuts: [number, number][][] = []
      for (let z = -44; z < -19; z += 3.58)
        cuts.push([
          [z, 0.41],
          [z + 0.62, 1.67],
          [z + 2.83, 1.67],
          [z + 2.26, 0.41],
        ])
      for (const s of [-1, 1]) {
        c.pierced(
          'shell',
          [
            [-46, -0.44],
            [-45, 2.21],
            [-18, 2.44],
            [-18, -0.43],
          ],
          cuts,
          0.18,
          s * 1.79,
        )
        const vents = Array.from({ length: 6 }, (_, i) =>
          Array.from({ length: 12 }, (_, k): [number, number] => [
            -16 + i * 1.72 + 0.6 * Math.cos((k * Math.PI) / 6),
            3.49 + 0.59 * Math.sin((k * Math.PI) / 6),
          ]),
        )
        c.pierced(
          'shell',
          [
            [-19.1, 2.42],
            [-18.6, 4.66],
            [-4.1, 4.66],
            [3.6, 3.16],
            [5.17, 1.42],
            [2.5, 0.15],
            [0.16, 1.59],
            [-5.7, 2.43],
          ],
          vents,
          0.49,
          s * 1.77,
          0.052,
        )
        c.profile(
          'trim',
          [
            [-5.94, 3.14],
            [-5.61, 4.11],
            [0.25, 3.12],
            [0.69, 2.27],
          ],
          0.12,
          s * 2.08,
          0.069,
        )
        c.tube('metal', [s * 2, 1.83, 2.13], 0.72, 0.33, 'x')
        c.tube('dark', [s * 2.19, 1.83, 2.13], 0.47, 0.16, 'x')
      }
      for (let z = -45.7; z < -17; z += 3.58)
        c.block('shell', [0, 2.26, z], [3.91, 0.32, 1.48], 0, 0.09)
      c.wire('dark', 0.37, [
        [-1.95, 4.1, -16],
        [-1.6, 4.46, -18.45],
        [0, 4.45, -19],
        [1.62, 4.44, -18.45],
        [1.95, 4.12, -16],
      ])
      c.form(
        'dark',
        [
          [-24.8, 1.62, 0.59, 3.37],
          [-24.26, 1.91, 0.89, 3.37],
          [-18.39, 1.94, 1.09, 3.44],
        ],
        0.39,
      )
      for (const sign of [-1, 1])
        for (let i = 0; i < 3; i++)
          c.block(
            'shell',
            [sign * 2, 3.32, -23.32 + i * 1.62],
            [0.21, 0.54, 1.26],
            0,
            0.095,
          )
      notch(c, -7, 4.6)
    } else {
      c.swell(
        'dark',
        [
          [-16, 1.24, 0.39, 2.71],
          [0.55, 1.17, 0.41, 2.47],
        ],
        0.52,
      )
      for (let z = -15.3; z < 0; z += 1.38)
        c.block('shell', [0, 3.17, z], [2.73, 0.41, 0.8], 0.02, 0)
      notch(c, -0.96, 4.32)
      c.swell(
        'dark',
        [
          [11, 1.58, 0.79, -0.56],
          [13, 1.99, 1.28, 0.03],
          [22, 2.07, 1.31, 0.65],
          [23, 1.97, 1.06, 0.5],
        ],
        0.63,
      )
    }
    c.profile(
      'shell',
      [
        [nose + 3, 1.69],
        [nose + 4, 3.96],
        [nose + 5.33, 3.82],
        [nose + 7, 1.74],
      ],
      1.73,
    )
    c.ring('dark', [0, 4.17, nose + 4.1], 0.81, 0.17)
    c.tube('metal', [0, 4, nose + 4.1], 0.11, 0.8, 'y')
    fore.swell(
      'trim',
      [
        [front, 1.34, 1.11, -1.51],
        [front + 1.75, 2.04, 1.68, -1.54],
        [front + 5, 2.29, 1.84, -1.55],
        [-23, 2.41, 1.77, -1.54],
        [-21, 2.29, 1.39, -1.66],
      ],
      spas ? 0.57 : 0.8,
    )
    for (const s of [-1, 1]) {
      const count = spas ? 9 : 4
      for (let i = 0; i < count; i++) {
        const z = front + 4.46 + i * (spas ? 1.29 : 3.81)
        fore.profile(
          'dark',
          [
            [z, -2.63],
            [z + 0.44, -0.64],
            [z + (spas ? 0.99 : 2.99), -0.64],
            [z + (spas ? 0.58 : 2.16), -2.64],
          ],
          0.16,
          2.31 * s,
          0.068,
        )
      }
    }
  }
  const body = c.finish(id)
  const casing = cartridge(p, 'shell-feed')
  casing.position.set(-1.5, -4, -10)
  casing.visible = false
  body.add(bolt.finish('bolt'), fore.finish(xm ? 'forend' : 'pump'), casing)
  const support: Point = [0, -0.73, spas ? -29.22 : nova ? -31.4 : -32.37]
  return {
    body,
    muzzle: [0, 0.94, nose],
    support,
    primary: [0, -2.4, 5],
    stockGrip: true,
  }
}
