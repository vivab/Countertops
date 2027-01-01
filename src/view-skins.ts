import { heavyPistol } from './heavy-pistol'
import { rifleProp } from './rifles'
import { marksman } from './marksman'
import { compact } from './compact'
import { shotgun } from './shotguns'
import * as T from 'three'
import { ak, usp } from '../tools/weapons'
import { shadeWeapon } from './weapon-finishes'
import { Sculpt, neutral, type Palette, type Point } from './sculpt'
export type { Point } from './sculpt'
// Individually art-directed prop silhouettes.  All values below are arbitrary
// screen-rig coordinates; the intentionally sealed shapes are decorative game art.
type SideArt = {
  shell: number
  metal: number
  trim: number
  palm: number
  nose: number
}
const pistols: Record<string, SideArt> = {
  p250: {
    shell: 0x313b44,
    metal: 0x576873,
    trim: 0x202c32,
    palm: 0.96,
    nose: -15.7,
  },
  dualies: {
    shell: 0x3a434c,
    metal: 0x505c60,
    trim: 0x655240,
    palm: 0.94,
    nose: -18.6,
  },
  revolver: {
    shell: 0x363c3d,
    metal: 0x6a7475,
    trim: 0x604e3c,
    palm: 1.02,
    nose: -22.4,
  },
}

// A continuous ergonomic sweep, modeled as art surfaces in the palm's frame.
// This is a closed contoured shape (not a working grip or any internal detail).
function sidePalm(p: Palette, width: number, warm: boolean) {
  const c = new Sculpt(p, warm)
  const w = width
  c.form(
    'dark',
    [
      [1.3, 1.5 * w, 1.7, 0.35],
      [3.1, 1.64 * w, 2.05, 0.48],
      [5.4, 1.73 * w, 2.4, 0.77],
      [8.6, 1.76 * w, 2.3, 1.4],
      [10.8, 1.64 * w, 2.05, 1.94],
      [11.8, 1.47 * w, 1.78, 2.12],
    ],
    0.37,
  )
  c.form(
    warm ? 'trim' : 'shell',
    [
      [3.9, 1.64 * w, 1.62, 0.45],
      [5.6, 1.8 * w, 1.96, 0.81],
      [8.25, 1.82 * w, 1.91, 1.33],
      [10, 1.67 * w, 1.44, 1.8],
    ],
    0.43,
  )
  c.form(
    'dark',
    [
      [10.9, 1.67 * w, 1.96, 1.97],
      [11.8, 1.71 * w, 1.97, 2.14],
      [12.1, 1.51 * w, 1.76, 2.16],
    ],
    0.34,
  )
  // Subtle small textured insets, chosen for readability at phone scale.
  for (const sign of [-1, 1])
    for (let i = 0; i < (warm ? 4 : 5); i++) {
      c.block(
        'dark',
        [sign * 1.77 * w, 0.76 + i * 0.18, 5.2 + i * 0.78],
        [0.08, 1.25, 0.19],
        0.12,
        0,
      )
    }
  return c
}

function handgun(id: string): HeldArtProp {
  const d = pistols[id],
    z = d.nose,
    wheel = id === 'revolver'
  const palette: Palette = {
    shell: d.shell,
    metal: wheel ? 0x78838a : id === 'dualies' ? 0xaab3bd : d.metal,
    trim: d.trim,
    dark: 0x181d22,
    lens: 0xb4e698,
  }
  const frame = new Sculpt(palette, wheel),
    slide = new Sculpt(palette)
  const drum = wheel ? new Sculpt(palette) : null
  const rounds = wheel
    ? new Sculpt({ ...palette, shell: 0xc1984c, metal: 0x9a8f7a })
    : null
  const w = id === 'p250' ? 1.52 : 1.55
  const stop = wheel ? -8.3 : z + (id === 'dualies' ? 5 : 1.3)
  const rear = id === 'p250' ? 2.97 : 3.34
  const pair = id === 'dualies'
  frame.swell(
    'dark',
    [
      [stop, w * 0.59, 0.37, -0.43],
      [stop + 0.71, w * 0.79, 0.79, -0.56],
      [stop + 2.1, w * 0.89, 0.84, -0.64],
      [-6.74, w * 0.95, 1.04, -0.87],
      [-3.61, w * 0.97, 1.18, -0.89],
      [0.17, w, 1.26, -0.95],
      [1.71, w * 0.96, 1.16, -0.76],
      [rear + 0.03, w * 0.7, 0.71, -0.54],
      [rear + 0.44, w * 0.47, 0.49, -0.21],
    ],
    wheel ? 0.79 : 0.54,
  )
  frame.wire(
    'dark',
    0.28,
    [
      [0, -1.34, -7.41],
      [0, -3.52, -7.57],
      [0, -4.76, -6.54],
      [0, -5.27, -4],
      [0, -5.03, -2.16],
      [0, -3.51, -1.08],
      [0, -1.44, -1.06],
    ],
    10,
  )
  frame.wire('metal', 0.26, [
    [0, -1.91, -3.72],
    [0, -2.62, -3.26],
    [0, -3.68, -3.32],
    [0, -4.24, -4.27],
  ])
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3 && !wheel; i++)
      frame.block(
        'shell',
        [s * (w - 0.24), -1.42, stop + 1.65 + i * 0.97],
        [0.55, 0.47, 0.71],
        0,
        0,
      )
    frame.tube('metal', [s * w, -1.12, -1], 0.32, 0.19, 'x')
    frame.block('shell', [s * w, -0.88, -3.14], [0.4, 0.51, 2.32], 0, 0.09)
  }
  // Rear knurl, rails, blade sight and recessed breech move as one assembly.
  if (drum) {
    slide.turned('metal', 1, [
      [z, 1.12],
      [z + 0.3, 1.28],
      [-9.8, 1.32],
      [-9, 1.65],
    ])
    slide.profile(
      'shell',
      [
        [z + 0.32, 1.35],
        [-9, 1.35],
        [-9, -1.12],
        [-17, -1.12],
        [z + 0.32, -0.27],
      ],
      1.73,
    )
    drum.turned('metal', 0, [
      [-8.97, 2.09],
      [-8.54, 2.53],
      [-2.96, 2.53],
      [-2.56, 2.12],
    ])
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      const x = Math.sin(a) * 1.44,
        y = Math.cos(a) * 1.44
      drum.tube('shell', [x, y, -2.53], 0.627, 0.093, 'z', 14)
      rounds!.tube('shell', [x, y, -3.96], 0.505, 3.21, 'z', 14)
      rounds!.tube('metal', [x, y, -2.34], 0.187, 0.079, 'z', 10)
      drum.tube(
        'shell',
        [Math.sin(a) * 2.22, Math.cos(a) * 2.22, -6.37],
        0.396,
        3.98,
      )
    }
    slide.profile(
      'shell',
      [
        [-3, -0.24],
        [3.41, -0.24],
        [3.33, 0.71],
        [2.26, 2.23],
        [1.08, 2.88],
        [-3.4, 2.88],
      ],
      3.32,
    )
  } else {
    if (pair) {
      // An exposed brushed barrel sits between two tapered side rails.
      frame.turned('metal', 1.45, [
        [z - 0.54, 0.74],
        [z - 0.28, 0.93],
        [-7.4, 0.93],
        [-6.3, 1.14],
        [-4.25, 1.11],
      ])
      slide.swell(
        'shell',
        [
          [z, 1.21, 0.88, 0.71],
          [z + 0.23, 1.44, 0.95, 0.72],
          [-6.81, w, 0.78, 0.69],
          [-4.97, w, 1.09, 0.92],
          [-4.23, w, 1.33, 1.21],
          [1.42, w, 1.33, 1.21],
          [rear, 1.26, 1.02, 1.04],
        ],
        0.59,
      )
      slide.turned('shell', 1.4, [
        [z, 1.03],
        [z + 0.29, 1.23],
        [z + 1.74, 1.23],
        [z + 2.26, 1.03],
      ])
      for (const s of [-1, 1]) {
        slide.profile(
          'shell',
          [
            [z + 1, 0.63],
            [z + 1, 1.96],
            [-6.62, 1.73],
            [-5.29, 2.06],
            [-3.67, 1.85],
            [-3.36, 0.41],
          ],
          0.39,
          1.26 * s,
          0.065,
        )
        frame.tube('metal', [s * 1.56, -0.56, -4.91], 0.48, 0.24, 'x')
      }
    } else {
      // Compact slide, rounded nose and a short raised spine.
      slide.swell(
        'shell',
        [
          [z, 1.05, 1.03, 1.23],
          [z + 0.59, 1.35, 1.29, 1.25],
          [z + 2.61, w, 1.36, 1.22],
          [-7.16, w, 1.34, 1.25],
          [0.5, w, 1.38, 1.26],
          [rear - 0.65, 1.47, 1.27, 1.17],
          [rear, 1.23, 1.08, 1.01],
        ],
        0.41,
        16,
      )
      slide.swell(
        'dark',
        [
          [z + 0.85, 0.71, 0.22, 2.34],
          [-9, 0.87, 0.27, 2.41],
        ],
        0.52,
      )
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const pos = rear - 1 - i * 0.52
        slide.block(
          'dark',
          [s * (w + 0.025), 1.22, pos],
          [0.111, 2.06, 0.214],
          -0.19,
          0,
        )
        slide.block(
          'metal',
          [s * (w + 0.084), 1.23, pos - 0.096],
          [0.046, 2.05, 0.061],
          -0.19,
          0,
        )
      }
      if (!pair)
        for (let i = 0; i < 5; i++) {
          slide.block(
            'dark',
            [s * (w - 0.016), 1.27, z + 3.26 + 0.54 * i],
            [0.091, 1.34, 0.23],
            -0.22,
            0.026,
          )
        }
      const start = z + 0.87
      slide.wire(
        'metal',
        0.048,
        [
          [s * (w - 0.23), 0.24, start],
          [s * (w - 0.13), 0.24, start + 2.53],
          [s * (w - 0.12), 0.24, -1.2],
        ],
        5,
      )
    }
    if (!pair) {
      slide.block('dark', [0.39, 2.56, -6.4], [2.19, 0.25, 4.52], 0, 0.104)
      slide.block('metal', [0.42, 2.66, -6.5], [1.99, 0.16, 3.94], 0, 0.058)
    }
    slide.block('dark', [0, 1.33, rear], [1.86, 1.96, 0.21], 0, 0.064)
    for (let j = 0; j < 6; j++)
      slide.block(
        'shell',
        [0, 0.69 + j * 0.234, rear + 0.136],
        [1.47, 0.112, 0.12],
        0,
        0,
      )
  }
  const frontY = wheel ? 2.62 : 2.88
  slide.block('dark', [0, frontY, z + 1.31], [0.59, 0.88, 1.39], -0.13, 0.071)
  slide.tube(
    pair ? 'metal' : 'lens',
    [0, frontY + 0.11, z + 2.07],
    0.177,
    0.075,
  )
  slide.block('dark', [0, 2.59, rear - 1.27], [2.79, 0.54, 1.94], 0, 0.11)
  for (const s of [-1, 1]) {
    slide.profile(
      'dark',
      [
        [rear - 2, 2.46],
        [rear - 1.47, 3.43],
        [rear - 0.26, 3.43],
        [rear - 0.15, 2.45],
      ],
      0.88,
      s * 0.91,
    )
    slide.tube(
      pair ? 'metal' : 'lens',
      [s * 0.92, 3.12, rear - 0.13],
      0.175,
      0.12,
    )
  }
  if (id !== 'p250') {
    frame.wire(
      'shell',
      0.45,
      [
        [0, -0.55, rear - 0.53],
        [0, 0.09, rear + 0.54],
        [0, 1.12, rear + 0.7],
        [0, 1.73, rear + 0.93],
      ],
      10,
    )
    frame.tube('shell', [0, 1.76, rear + 0.97], 0.64, 0.81, 'x', 18)
    frame.tube('dark', [0, 1.76, rear + 0.97], 0.34, 0.834, 'x', 16)
    for (const s of [-1, 1]) {
      frame.tube('shell', [s * w, 0.09, 0.38], 0.52, 0.41, 'x')
      frame.profile(
        'shell',
        [
          [0.37, 0.49],
          [1.88, 0.17],
          [1.97, -0.15],
          [0.32, -0.21],
        ],
        0.29,
        s * (w + 0.18),
        0.053,
      )
    }
  }
  frame.append(
    sidePalm(palette, d.palm, wheel || id === 'dualies'),
    Math.PI / 2,
  )
  const body = frame.finish(id)
  body.add(slide.finish(wheel ? 'barrel' : 'bolt'))
  if (drum) {
    const cylinder = drum.finish('cylinder')
    cylinder.position.y = 0.49
    cylinder.add(rounds!.finish('speed-loader'))
    body.add(cylinder)
  }
  const primary: Point = [0, -7, 1],
    muzzle: Point = [0, 1.05, z]
  let magContact: Point | undefined
  if (id !== 'revolver') {
    // The magazine detaches independently of the slide.
    const a = new Sculpt(palette)
    a.form(
      'dark',
      [
        [-1.6, 1.38, 0.5, 0.0],
        [1.1, 1.4, 0.62, 0.0],
        [3.6, 1.31, 0.47, 0.0],
      ],
      0.43,
    )
    a.form(
      'dark',
      [
        [-1.65, 1.29, 0.14, -0.36],
        [1.6, 1.43, 0.22, -0.36],
        [3.66, 1.28, 0.12, -0.36],
      ],
      0.36,
    )
    a.block('dark', [0, 3.8, 0.95], [2.65, 7.7, 3.2], -0.09, 0.57)
    const token = a.finish('mag')
    token.position.set(0, -11.75, 1.1)
    body.add(token)
    magContact = [0, 3.1, 0.85]
  }
  return { body, muzzle, primary, magContact }
}

function serviceBlade(id: 'knife-t' | 'knife-ct'): HeldArtProp {
  const olive = id === 'knife-t'
  const p: Palette = {
    ...neutral,
    shell: 0x3f3c35,
    metal: 0xb6bac0,
    trim: olive ? 0x535740 : 0x36393a,
    dark: 0x222729,
  }
  const c = new Sculpt(p)
  // Rounded palm-sized display handle: smoothly changing cross-sections.
  c.swell(
    'dark',
    [
      [-6.1, 1.34, 1.4, 0],
      [-5.37, 1.46, 1.48, 0],
      [-4.8, 1.28, 1.38, 0],
      [-2.2, 1.28, 1.37, 0],
      [1, 1.3, 1.38, 0],
      [4.3, 1.24, 1.27, 0],
      [5.16, 1.42, 1.39, 0],
      [5.9, 1.43, 1.42, 0],
    ],
    0.87,
    20,
  )
  for (let i = 0; i < 8; i++) {
    const z = -4.5 + i * 1.25,
      r = i > 5 ? 1.32 : 1.36
    c.swell(
      'trim',
      [
        [z - 0.29, r - 0.1, r, 0],
        [z - 0.22, r, r + 0.046, 0],
        [z + 0.22, r, r + 0.046, 0],
        [z + 0.27, r - 0.08, r, 0],
      ],
      0.9,
      16,
    )
  }
  c.form(
    'metal',
    [
      [-6.8, 0.94, 2.04, 0.12],
      [-6.05, 1.4, 2.33, 0.07],
      [-5.58, 1.48, 1.99, 0.04],
    ],
    0.2,
  )
  c.form(
    'shell',
    [
      [5.4, 1.65, 1.75, 0.03],
      [6, 1.9, 1.81, 0.02],
      [6.7, 1.63, 1.55, 0.02],
    ],
    0.45,
  )
  // Flat ground facets on both sides meet along the keen edge. Each station
  // gives a contour along the spine and belly, including the clipped point.
  const stations: [number, number, number][] = [
    [-6.64, 1.58, -1.52],
    [-8.4, 1.64, -1.47],
    [-9.12, 1.64, -1.81],
    [-17.6, 1.64, -1.78],
    [-20.94, 1.44, -1.34],
    [-23.26, olive ? 1.27 : 0.96, -0.75],
    [-26, 0.61, 0.58],
  ]
  c.blade(stations)
  c.profile(
    'dark',
    [
      [-6.72, -3.48],
      [-5.97, -3.24],
      [-5.86, 2.54],
      [-6.27, 3.18],
      [-6.79, 3.15],
    ],
    2.17,
    0,
    0.12,
  )
  c.ring('shell', [0, 3.39, -6.37], 1.23, 0.287)
  if (olive) c.tube('dark', [0, 0, 6.74], 1.45, 0.64)
  for (let j = 0; j < 9; j++) {
    const z = -9.62 - j * 1.01
    c.profile(
      'shell',
      [
        [z, 1.53],
        [z - 0.09, 1.89],
        [z - 0.64, 1.56],
      ],
      0.51,
      0,
      0.018,
    )
  }
  for (const s of [-1, 1]) {
    c.tube('metal', [s * 1.34, 0.11, 4.66], 0.36, 0.18, 'x')
    c.tube('dark', [s * 1.46, 0.11, 4.66], 0.19, 0.06, 'x')
    c.profile(
      'shell',
      [
        [-9, 0.78],
        [-10, 1.23],
        [-17.63, 1.19],
        [-18.41, 0.81],
        [-17, 0.49],
        [-10, 0.37],
      ],
      0.045,
      s * 0.385,
      0.03,
    )
    for (let i = 0; i < 3; i++)
      c.block(
        'dark',
        [s * 0.4, 0.26, -8 + i * 0.31],
        [0.026, 0.85, 0.132],
        -0.24,
        0,
      )
  }
  const body = c.finish(id)
  return { body, muzzle: [0, 0, stations.at(-1)![0]], primary: [0, 0, 0] }
}
export const DUAL_LANE = -30
export interface HeldArtProp {
  stockGrip?: boolean
  body: T.Group
  muzzle: Point
  primary?: Point
  support?: Point
  magContact?: Point
  muzzleUncovered?: Point
}
/** Lightweight homegrown graphic props, composed only on first selection and reused. */
function classicProp(id: 'ak47' | 'usp'): HeldArtProp {
  const source = new T.Group()
  source.name = id
  const build = id === 'ak47' ? ak : usp
  build(source)
  const body = Sculpt.classic(source)
  if (id === 'ak47')
    return {
      body,
      muzzle: [0, 0, -63],
      primary: [0, -7, 1.1],
      support: [0, 0, -26.5],
      magContact: [0, -8, -1.6],
    }
  return {
    body,
    muzzle: [0, 0.66, -32.55],
    muzzleUncovered: [0, 0.66, -17],
    primary: [0, -7, 1],
    magContact: [0, -8.7, 1.2],
  }
}
export function makeHeldProp(id: string): HeldArtProp | null {
  const prop = buildProp(id)
  if (prop) shadeWeapon(id, prop.body)
  return prop
}
function buildProp(id: string): HeldArtProp | null {
  if (id === 'ak47' || id === 'usp') return classicProp(id)
  if (id === 'knife-t' || id === 'knife-ct') return serviceBlade(id)
  if (['awp', 'scout', 'g3sg1'].includes(id)) return marksman(id)
  if (['p90', 'mp5', 'mp7', 'mac10', 'ump45'].includes(id)) return compact(id)
  if (['nova', 'spas', 'xm1014', 'sawedoff'].includes(id)) return shotgun(id)
  if (id === 'deagle') return heavyPistol()
  if (pistols[id]) {
    const prop = handgun(id)
    if (id === 'dualies') {
      const lead = prop.body
      const twin = lead.clone(true)
      lead.name = 'lead'
      twin.name = 'twin'
      twin.position.set(DUAL_LANE, -0.8, 1)
      prop.body = new T.Group()
      prop.body.name = id
      prop.body.add(lead, twin)
    }
    return prop
  }
  return rifleProp(id)
}
export { makeArenaProp, type ArenaPropKind } from './arena-props'
