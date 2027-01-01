import { Sculpt, type Palette } from './sculpt'
import type { HeldArtProp } from './view-skins'

// Original, closed viewmodel surfaces. Rig coordinates follow the shared
// pistol palm, with the point of view looking down the negative Z axis.
const graphite: Palette = {
  shell: 0x343338,
  metal: 0x646469,
  trim: 0x242326,
  dark: 0x15151a,
  lens: 0x9b9790,
}
const nose = -22.8

function upper(frame: Sculpt, slide: Sculpt) {
  // A continuous polished bevel under a narrow, flat spine. The two
  // shoulders catch the light independently when the wrist rolls.
  frame.ridge(
    'metal',
    nose,
    -9.41,
    [
      [0.65, 2.95],
      [0.81, 2.88],
      [1.77, 1.58],
      [1.85, 1.42],
      [1.85, 0.54],
      [1.68, 0.37],
    ],
    0.07,
  )
  frame.ridge('shell', nose + 0.08, -9.34, [
    [1.73, 0.54],
    [1.85, 0.49],
    [1.85, -0.54],
    [1.54, -1.04],
    [1.35, -1.16],
  ])
  frame.ridge(
    'shell',
    nose + 0.18,
    -9.56,
    [
      [0.68, 3.04],
      [0.74, 2.96],
      [0.74, 2.74],
    ],
    0.028,
  )
  frame.profile(
    'dark',
    [
      [nose + 0.21, 3.02],
      [nose + 0.83, 3.72],
      [nose + 1.47, 3.72],
      [nose + 1.26, 3.03],
    ],
    0.43,
    0,
    0.048,
  )
  frame.tube('shell', [0, 1.01, nose - 0.015], 1.085, 0.129, 'z', 24)
  frame.tube('dark', [0, 1.01, nose - 0.098], 0.815, 0.052, 'z', 24)
  frame.tube('dark', [0, -0.55, nose - 0.021], 0.325, 0.085)
  // The travelling rear housing overlaps a darker static inset. This
  // leaves a continuous contour when the slide pauses above an empty grip.
  frame.ridge(
    'shell',
    -10.06,
    -3.88,
    [
      [0.71, 2.69],
      [1.46, 1.68],
      [1.56, 1.29],
      [1.56, -0.63],
    ],
    0.07,
  )
  slide.ridge(
    'shell',
    -9.34,
    3.67,
    [
      [0.96, 2.31],
      [1.31, 2.12],
      [1.73, 1.68],
      [1.79, 1.53],
      [1.79, -0.56],
      [1.68, -0.69],
    ],
    0.064,
  )
  slide.ridge(
    'metal',
    -9.31,
    -5.58,
    [
      [0.66, 2.9],
      [1.02, 2.76],
      [1.38, 2.39],
      [1.53, 1.94],
      [1.32, 1.83],
    ],
    0.08,
  )
  slide.ridge(
    'shell',
    -5.51,
    3.44,
    [
      [0.76, 2.97],
      [1.19, 2.69],
      [1.54, 2.18],
      [1.54, 1.84],
    ],
    0.062,
  )
  slide.ridge('dark', 1.22, 3.41, [
    [1.11, 3.19],
    [1.53, 2.79],
    [1.53, 2.4],
    [0.88, 2.28],
  ])
  // Rebated black rear face, two separate sight ears, bevelled safety
  // paddles and a row of narrow raised ribs with shadowed valleys.
  slide.profile(
    'dark',
    [
      [3.47, 2],
      [3.77, 1.85],
      [3.77, -0.44],
      [3.5, -0.47],
    ],
    2.46,
  )
  for (const s of [-1, 1]) {
    slide.profile(
      'shell',
      [
        [1.52, 3.13],
        [2.31, 3.81],
        [3.01, 3.81],
        [3.38, 3.15],
      ],
      0.91,
      0.854 * s,
      0.048,
    )
    slide.tube('metal', [s * 0.87, 3.48, 3.24], 0.105, 0.177)
    slide.profile(
      'shell',
      [
        [-9.21, 1.56],
        [-3.97, 1.56],
        [-4.34, -0.51],
        [-9.21, -0.51],
      ],
      0.13,
      s * 1.825,
      0.037,
    )
    slide.profile(
      'shell',
      [
        [-0.7, 1.56],
        [3.49, 1.56],
        [3.49, -0.51],
        [-1.07, -0.51],
      ],
      0.13,
      s * 1.825,
      0.037,
    )
    for (let i = 0; i < 6; i++) {
      const z = -3.69 + i * 0.474
      slide.profile(
        'shell',
        [
          [z, 1.53],
          [z + 0.197, 1.53],
          [z - 0.191, -0.495],
          [z - 0.388, -0.495],
        ],
        0.13,
        s * 1.847,
        0.042,
      )
    }
    slide.tube('dark', [s * 1.97, 0.78, 2.11], 1.04, 0.26, 'x', 22)
    slide.profile(
      'shell',
      [
        [-0.31, 1.69],
        [0.36, 2.02],
        [2.36, 1.63],
        [2.89, 1.25],
        [3.04, 0.74],
        [2.83, 0.24],
        [2.53, -0.01],
        [1.95, -0.1],
        [1.56, 0.04],
        [-0.18, 1.06],
      ],
      0.32,
      s * 2.087,
      0.089,
    )
    slide.tube('dark', [s * 2.36, 0.79, 2.11], 0.595, 0.094, 'x', 22)
    slide.tube('shell', [s * 2.408, 0.79, 2.11], 0.462, 0.061, 'x', 20)
    slide.tube('dark', [s * 2.441, 0.79, 2.11], 0.196, 0.048, 'x', 12)
    slide.block(
      'metal',
      [s * 2.467, 0.79, 2.11],
      [0.011, 0.052, 0.254],
      -0.56,
      0,
    )
    for (let i = 0; i < 4; i++)
      slide.block(
        'dark',
        [s * 2.34, 1.42 - i * 0.049, 0.072 + i * 0.18],
        [0.029, 0.367, 0.066],
        -0.34,
        0,
      )
    frame.profile(
      'dark',
      [
        [nose + 0.9, 0.446],
        [nose + 1.13, 0.575],
        [-9.91, 0.575],
        [-9.42, 0.82],
        [-9.42, 0.438],
      ],
      0.032,
      s * 1.922,
      0.012,
    )
  }
}
function lower(c: Sculpt) {
  c.profile(
    'shell',
    [
      [-21.12, -0.72],
      [3.43, -0.72],
      [3.19, -1.55],
      [2.85, -1.81],
      [2.68, -2.61],
      [3.01, -4.76],
      [-1.88, -4.76],
      [-2.23, -2.02],
      [-2.57, -1.71],
      [-7.27, -1.71],
      [-8.37, -2.13],
      [-9.71, -1.66],
      [-20.64, -1.57],
    ],
    2.67,
    0,
    0.135,
  )
  c.swell(
    'shell',
    [
      [2.4, 1.29, 0.49, -1.07],
      [2.98, 1.44, 0.52, -1.09],
      [3.57, 1.39, 0.423, -0.998],
      [4.67, 1.135, 0.391, -0.653],
      [5.01, 0.92, 0.35, -0.541],
      [5.11, 0.75, 0.19, -0.503],
    ],
    0.83,
    16,
  )
  c.profile(
    'shell',
    [
      [-21.45, -0.76],
      [-8.74, -0.76],
      [-8.74, -1.2],
      [-9.24, -1.53],
      [-20.67, -1.53],
      [-21.45, -1.06],
    ],
    3.02,
    0,
    0.095,
  )
  // Angular outer bow and a softer, open inner contour share one rim.
  c.pierced(
    'shell',
    [
      [-8.41, -1.54],
      [-1.44, -1.54],
      [-1.41, -5.66],
      [-2.59, -5.29],
      [-6.34, -5.32],
      [-7.19, -5.05],
      [-7.87, -4.36],
      [-8.14, -3.79],
    ],
    [
      [
        [-7.46, -1.72],
        [-2.14, -1.72],
        [-1.75, -4.24],
        [-1.94, -4.71],
        [-2.58, -5.02],
        [-6.09, -5.02],
        [-6.79, -4.8],
        [-7.23, -4.37],
        [-7.46, -3.86],
      ],
    ],
    1.01,
    0,
    0.07,
  )
  for (const s of [-1, 1]) {
    c.tube('shell', [s * 1.49, -1.71, -8.51], 0.537, 0.36, 'x', 18)
    c.tube('dark', [s * 1.681, -1.71, -8.51], 0.315, 0.071, 'x', 18)
    c.tube('metal', [s * 1.73, -1.71, -8.51], 0.205, 0.04, 'x', 16)
    c.profile(
      'shell',
      [
        [-5.65, -0.79],
        [-1.24, -0.79],
        [-0.94, -1.34],
        [-4.64, -1.34],
      ],
      0.25,
      1.517 * s,
      0.054,
    )
    c.tube('metal', [s * 1.634, -1.11, -5.71], 0.319, 0.39, 'x', 18)
    c.tube('dark', [s * 1.69, -3.11, -0.95], 0.54, 0.38, 'x', 18)
    c.tube('metal', [s * 1.919, -3.11, -0.95], 0.36, 0.089, 'x', 18)
  }
  // Narrow hooked silhouette visible through the notch between the sights.
  c.pierced(
    'shell',
    [
      [3.46, -0.62],
      [4.43, -0.24],
      [4.96, 1.32],
      [4.82, 1.97],
      [4.37, 2.3],
      [3.84, 2.08],
      [3.52, 1.29],
    ],
    [
      [
        [3.99, 0.75],
        [4.48, 0.78],
        [4.56, 1.5],
        [4.35, 1.71],
        [4.11, 1.64],
      ],
    ],
    0.85,
    0,
    0.064,
  )
  for (let i = 0; i < 6; i++) {
    const y = 0.841 + i * 0.205
    const z = 5.025 - (y < 1.32 ? (1.32 - y) * 0.34 : (y - 1.32) * 0.216)
    c.block('metal', [0, y, z], [0.74, 0.057, 0.091], 0, 0)
  }
}

function grip(c: Sculpt) {
  const inset = new Sculpt(graphite)
  inset.swell(
    'shell',
    [
      [2.28, 1.34, 2, 0.1],
      [3.26, 1.59, 2.38, 0.26],
      [4.43, 1.68, 2.52, 0.38],
      [5.82, 1.74, 2.56, 0.63],
      [8, 1.72, 2.67, 1.19],
      [10.61, 1.69, 2.68, 1.86],
      [12.26, 1.71, 2.69, 2.22],
      [12.41, 1.65, 2.6, 2.24],
    ],
    0.45,
    20,
  )
  c.append(inset, Math.PI / 2)
  c.profile(
    'dark',
    [
      [-1.57, -4.55],
      [-0.83, -3.96],
      [1, -3.71],
      [2.28, -4.09],
      [2.77, -4.84],
      [3.26, -7.42],
      [4.36, -11.92],
      [-0.16, -11.92],
      [-1.69, -5.58],
    ],
    3.34,
    0,
    0.172,
  )
  // Recessed charcoal grip panels with a small, original relief mark.
  const marks: [number, number][] = []
  for (let row = 0; row < 32; row++) {
    const y = -5.12 - 0.19 * row
    for (let i = 0; i < 8; i++) {
      const z = 0.03 - 0.23 * (y + 8.13) + 0.39 * i + 0.195 * (row % 2)
      if (
        Math.hypot(z - 1.36, y + 8.13) < 1.02 ||
        Math.hypot(z - 0.28, y + 5.75) < 0.48 ||
        Math.hypot(z - 2.35, y + 10.51) < 0.48
      )
        continue
      marks.push([z, y])
    }
  }
  c.checkering('trim', 1.918, marks, 0.17)
  for (const s of [-1, 1]) {
    c.profile(
      'trim',
      [
        [-1.08, -4.98],
        [0.08, -4.49],
        [1.37, -4.51],
        [2.06, -4.99],
        [2.51, -6.14],
        [3.77, -11.36],
        [0.21, -11.36],
        [-1.1, -5.67],
      ],
      0.08,
      s * 1.793,
      0.086,
    )
    c.tube('dark', [s * 1.936, -8.13, 1.36], 0.891, 0.065, 'x', 22)
    c.tube('shell', [s * 1.97, -8.13, 1.36], 0.777, 0.068, 'x', 22)
    c.tube('trim', [s * 2.016, -8.13, 1.36], 0.676, 0.039, 'x', 22)
    for (const dir of [-1, 1]) {
      const relief: [number, number][] = [
        [0.016, -0.481],
        [0.56, 0.274],
        [0.22, 0.171],
        [0.095, 0.359],
        [0.049, 0.135],
      ]
      c.profile(
        'metal',
        relief.map(([z, y]) => [1.36 + z * dir, y - 8.13]),
        0.059,
        s * 2.036,
        0,
      )
    }
    for (const [z, y] of [
      [0.28, -5.75],
      [2.35, -10.51],
    ]) {
      c.tube('dark', [s * 1.936, y, z], 0.325, 0.074, 'x', 16)
      c.tube('shell', [s * 1.98, y, z], 0.223, 0.049, 'x', 16)
      c.block('dark', [s * 2.01, y, z], [0.026, 0.061, 0.356], 0.71, 0)
    }
  }
}

export function heavyPistol(): HeldArtProp {
  const frame = new Sculpt(graphite),
    slide = new Sculpt(graphite)
  upper(frame, slide)
  lower(frame)
  grip(frame)
  const body = frame.finish('deagle')
  body.add(slide.finish('bolt'))

  const finger = new Sculpt(graphite)
  finger.profile(
    'metal',
    [
      [-0.81, 0.27],
      [0.46, 0.27],
      [0.58, -0.59],
      [0.57, -1.23],
      [0.41, -1.79],
      [-0.19, -2.46],
      [-0.77, -2.62],
      [-0.58, -2.4],
      [-0.15, -1.83],
      [0.02, -1.24],
      [-0.11, -0.72],
    ],
    0.52,
    0,
    0.059,
  )
  const trigger = finger.finish('trigger')
  trigger.position.set(0, -1.69, -4.01)
  body.add(trigger)

  const insert = new Sculpt(graphite)
  insert.block('shell', [0, 4.14, -0.94], [2.39, 8.35, 3.54], -0.229, 0.24)
  insert.form(
    'dark',
    [
      [-2.97, 1.41, 0.29, -0.06],
      [-2.61, 1.81, 0.38, 0.01],
      [2.25, 1.81, 0.38, 0.01],
      [2.81, 1.55, 0.26, 0.02],
    ],
    0.324,
  )
  insert.form(
    'shell',
    [
      [-2.48, 1.31, 0.119, -0.318],
      [2.41, 1.31, 0.119, -0.318],
    ],
    0.45,
  )
  const mag = insert.finish('mag')
  mag.position.set(0, -12.63, 2.28)
  body.add(mag)
  return {
    body,
    muzzle: [0, 1.01, nose],
    primary: [0, -7, 1],
    magContact: [0, 3.1, -0.72],
  }
}
