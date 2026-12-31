import * as T from 'three'
import { Sculpt, type Palette, type Point, type Section } from './sculpt'
import type { HeldArtProp } from './view-skins'

type Design = {
  length: number
  tail: number
  width: number
  height: number
  shell: number
  trim: number
}
const designs: Record<string, Design> = {
  famas: {
    length: 49,
    tail: 11,
    width: 3.24,
    height: 2.65,
    shell: 0x42494e,
    trim: 0x454947,
  },
  m16: {
    length: 68,
    tail: 24,
    width: 2.45,
    height: 2.31,
    shell: 0x3c4044,
    trim: 0x333439,
  },
  m4: {
    length: 59,
    tail: 19,
    width: 2.48,
    height: 2.41,
    shell: 0x3c4046,
    trim: 0x313337,
  },
  m4a1: {
    length: 65,
    tail: 21,
    width: 2.44,
    height: 2.18,
    shell: 0x45494b,
    trim: 0x34363a,
  },
  akr12: {
    length: 57,
    tail: 17,
    width: 2.8,
    height: 2.65,
    shell: 0x565e5b,
    trim: 0x303338,
  },
  galil: {
    length: 53,
    tail: 20,
    width: 2.62,
    height: 2.51,
    shell: 0x3c474e,
    trim: 0x8c4f31,
  },
  m249: {
    length: 64,
    tail: 20,
    width: 3.5,
    height: 3.1,
    shell: 0x606957,
    trim: 0x4c5348,
  },
}
function bow(c: Sculpt, forward = -7, bottom = -5.35) {
  c.profile(
    'dark',
    [
      [forward, -1.2],
      [forward + 0.14, bottom + 0.66],
      [forward + 0.88, bottom],
      [-1.45, bottom],
      [-0.65, -4.5],
      [-0.65, -1.3],
      [-1.06, -1.3],
      [-1.11, -4.22],
      [-1.68, bottom + 0.42],
      [forward + 1, bottom + 0.42],
      [forward + 0.55, bottom + 0.94],
      [forward + 0.41, -1.2],
    ],
    1,
    0,
    0.065,
  )
  c.profile(
    'metal',
    [
      [-3.5, -1.65],
      [-2.8, -1.85],
      [-2.67, -3.3],
      [-3.14, -4.04],
      [-3.92, -4.35],
      [-3.26, -3.55],
      [-3.13, -2.8],
    ],
    0.46,
  )
}

function stock(c: Sculpt, id: string, d: Design) {
  const end = d.tail + 6
  if (id === 'm16') {
    // Broad, fixed, tapered comb and flared heel instead of a sliding stock.
    c.turned('shell', 0.4, [
      [2, 1.31],
      [5.4, 1.78],
      [6.8, 1.77],
    ])
    c.swell(
      'trim',
      [
        [5, 1.61, 1.71, 0.28],
        [7, 1.79, 1.93, 0.25],
        [11, 1.97, 2.44, -0.23],
        [19, 2.08, 3.54, -1.23],
        [end - 1, 2.33, 4.91, -2.39],
        [end, 2.25, 4.83, -2.38],
      ],
      0.69,
      24,
    )
    c.swell(
      'dark',
      [
        [end - 0.2, 2.36, 5, -2.42],
        [end + 0.38, 2.4, 5.05, -2.44],
        [end + 1.1, 2.25, 4.9, -2.39],
      ],
      0.56,
    )
    c.wire('shell', 0.23, [
      [0, -6.23, end - 4],
      [0, -7.41, end - 4],
      [0, -7.64, end - 1],
      [0, -6.9, end - 1],
    ])
    return
  }
  if (id === 'm249' || id === 'famas') {
    const wide = id === 'famas'
    const high = wide ? 2.45 : 1.75,
      low = wide ? -5.4 : -7
    const half = wide ? 2.65 : 2.08
    const mid = (high + low) * 0.5,
      depth = (high - low) * 0.5
    c.swell(
      'trim',
      [
        [2, 1.61, 1.32, -0.32],
        [6, half * 0.74, 1.52, -0.47],
        [9, half * 0.83, (high + 2.42) / 2, (high - 2.42) / 2],
        [end - 3, half, depth, mid],
        [end, half * 0.94, depth, mid],
      ],
      0.69,
      24,
    )
    c.swell(
      'dark',
      [
        [end - 0.84, half, depth + 0.07, mid],
        [end - 0.42, half + 0.15, depth + 0.26, mid],
        [end + 0.29, half + 0.11, depth + 0.27, mid],
        [end + 0.66, half - 0.16, depth + 0.04, mid],
      ],
      0.64,
      24,
    )
    if (!wide) {
      c.swell(
        'shell',
        [
          [7, 1.42, 0.51, 1.43],
          [10, 2.1, 1.36, 2],
          [end - 5, 2.1, 1.36, 2],
          [end - 3, 1.98, 1.17, 1.71],
          [end - 1.42, 1.83, 0.77, 1.24],
        ],
        0.81,
      )
      for (const x of [-2.05, 2.05])
        c.tube('metal', [x, -1.78, end - 4], 0.48, 0.21, 'x')
    }
    return
  }
  if (id === 'galil') {
    c.wire('shell', 0.75, [
      [0, 1.14, 3],
      [0, 1.41, 6],
      [0, 0.94, end - 1],
      [0, -0.35, end],
    ])
    c.wire('shell', 0.59, [
      [0, -1.69, 4.1],
      [0, -1.92, 7.3],
      [0, -5.51, end - 1],
      [0, -5.8, end],
    ])
    c.tube('trim', [0, 1.03, 15], 1.13, 13.4)
    c.tube('shell', [0, 0.36, 4], 1.3, 4.3, 'y')
    c.tube('metal', [0, 2.4, 4], 1.03, 0.41, 'y')
  } else if (id === 'm4' || id === 'm4a1') {
    c.turned('shell', 0.36, [
      [3, 1.41],
      [6, 1.51],
      [6.26, 1.26],
      [14, 1.26],
    ])
    c.swell(
      'dark',
      [
        [8, 1.53, 1.49, 0.38],
        [9, 1.73, 1.64, 0.37],
        [end, 1.76, 1.66, 0.35],
      ],
      0.84,
    )
    c.pierced(
      'trim',
      [
        [8, 0.56],
        [end, 1.44],
        [end, -6.43],
        [end - 2.6, -6.13],
        [8, -1.36],
      ],
      [
        [
          [13, -1.13],
          [end - 1.11, -1.03],
          [end - 1.22, -4.73],
        ],
      ],
      2.42,
      0,
      0.24,
    )
    for (const sign of [-1, 1]) {
      const x = sign * 1.29
      if (id === 'm4') {
        c.profile(
          'trim',
          [
            [8, -1],
            [end, -1],
            [end, -6],
            [end - 3, -6],
            [10, -2.2],
          ],
          0.28,
          x,
        )
        c.tube('dark', [sign * 1.61, -4.23, end - 3.1], 0.92, 0.35, 'x')
        c.tube('shell', [sign * 1.82, -4.23, end - 3.1], 0.63, 0.14, 'x')
        c.block(
          'dark',
          [sign * 1.61, -1.87, end - 5.04],
          [0.12, 0.59, 6],
          0,
          0.057,
        )
      }
      c.tube('metal', [sign * 1.41, -1.67, 11.38], 0.32, 0.19, 'x')
    }
    c.profile(
      'dark',
      [
        [10, -1.33],
        [14, -2.73],
        [16, -4.78],
        [10, -2.66],
      ],
      1.85,
    )
  } else {
    c.tube('dark', [0, 0.17, (end + 3) * 0.5], 1.38, end - 3)
    c.tube('metal', [0, 0.17, 5.25], 1.63, 0.69)
    c.form(
      'trim',
      [
        [7, 1.47, 1.38, 0.13],
        [9, 1.84, 1.62, 0.17],
        [end - 1, 1.95, 1.75, 0.26],
      ],
      0.78,
    )
    c.profile(
      'trim',
      [
        [8, 0.3],
        [end - 0.5, 0.2],
        [end, -6.45],
        [end - 1.6, -6.34],
        [12, -2.52],
        [8, -1.43],
      ],
      2.76,
      0,
      0.22,
    )
    for (const s of [-1, 1]) {
      c.profile(
        'dark',
        [
          [13, -1],
          [end - 2, -1],
          [end - 2, -4.54],
        ],
        0.1,
        s * 1.58,
      )
      c.block(
        'shell',
        [s * 1.69, 0.73, (8 + end) * 0.5],
        [0.45, 1.4, end - 8],
        0,
        0.16,
      )
      c.tube('metal', [s * 2, -0.91, 10], 0.31, 0.33, 'x')
    }
    c.profile(
      'dark',
      [
        [8.2, -1.39],
        [12, -2.22],
        [13, -3.55],
        [8.6, -2.49],
      ],
      1.6,
    )
  }
  c.profile(
    'dark',
    [
      [end - 1.15, 1.48],
      [end + 0.41, 1.55],
      [end + 0.8, -6.55],
      [end - 0.73, -6.47],
    ],
    3.27,
    0,
    0.18,
  )
  for (let i = 0; i < 9; i++)
    c.block(
      'shell',
      [0, 0.87 - i * 0.8, end + 0.48 + i * 0.043],
      [3.1, 0.35, 0.34],
      0,
      0,
    )
}

function forearm(c: Sculpt, id: string, front: number, w: number) {
  if (id === 'm4' || id === 'm4a1' || id === 'm16') {
    // Ribbed two-piece round handguard with a taper towards the front post.
    c.turned('dark', 0.42, [
      [front, 1.98],
      [front + 1.23, 2.38],
      [-20.2, 2.82],
      [-18.7, 2.45],
    ])
    const n = id === 'm16' ? 15 : id === 'm4a1' ? 13 : 9
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n
      const z = front + 1.3 + (-21 - front) * t
      c.tube(
        'trim',
        [0, 0.42, z],
        2.47 + t * 0.47,
        id === 'm4' ? 0.45 : 0.66,
        'z',
        20,
      )
    }
    for (const side of [-1, 1]) {
      c.wire('shell', 0.094, [
        [side * 2.35, 0.42, front + 1.2],
        [side * 2.63, 0.42, -30.01],
        [side * 2.83, 0.42, -19.94],
      ])
    }
    if (id !== 'm4a1') {
      c.profile(
        'dark',
        [
          [-17, 2.07],
          [2.5, 2.04],
          [2.35, 2.87],
          [-17, 2.87],
        ],
        2.28,
      )
      for (let z = -16.6; z < 2.1; z += 1.17)
        c.block('shell', [0, 3.03, z], [2.52, 0.41, 0.68], 0, 0)
    }
    if (id === 'm16') {
      for (const sign of [-1, 1]) {
        c.block('dark', [0, 0.42 + sign * 2.65, -33], [2.1, 0.58, 22], 0, 0)
        for (let z = -44; z < -22; z += 1.45)
          c.block('shell', [0, 0.42 + sign * 3.03, z], [2.65, 0.38, 0.74], 0, 0)
      }
    }
  } else if (id === 'galil') {
    c.swell(
      'trim',
      [
        [front, 1.61, 1.13, -0.36],
        [front + 1.8, 2.23, 1.93, -0.33],
        [-36.71, 2.47, 2.03, -0.33],
        [-20.37, 2.5, 2.11, -0.27],
        [-18, 2.08, 1.62, -0.27],
      ],
      0.65,
    )
    c.tube('shell', [0, 2.31, -30], 1.22, 26)
    c.tube('dark', [0, 2.38, -26], 1.26, 4)
    for (const z of [-41.91, -19.77])
      c.swell(
        'shell',
        [
          [z - 0.54, 2.24, 2.54, 0.32],
          [z + 0.44, 2.37, 2.64, 0.35],
        ],
        0.71,
      )
    for (const s of [-1, 1]) {
      c.profile(
        'dark',
        [
          [-40, 1.62],
          [-38, 2.44],
          [-22, 2.58],
          [-20.84, 1.12],
          [-39, 0.91],
        ],
        0.19,
        s * 1.83,
      )
      for (let j = 0; j < 5; j++)
        c.block(
          'shell',
          [s * 2, 1.62, -37 + 3.33 * j],
          [0.28, 1.28, 1.21],
          0.28,
          0.071,
        )
      for (let j = 0; j < 6; j++)
        c.tube('shell', [s * 2.43, -1.89, -38 + j * 3], 0.24, 1.78, 'z')
    }
    c.swell(
      'shell',
      [
        [-17, 1.73, 1.55, 1.76],
        [-16, 2, 1.67, 1.83],
        [1.84, 2, 1.71, 1.74],
        [4, 1.59, 1.22, 1.58],
      ],
      0.69,
    )
    c.tube('dark', [0, 2.17, -40.12], 1.42, 2.1)
    c.pierced(
      'shell',
      [
        [-46, 0.5],
        [-44, 3.54],
        [-41.52, 3.64],
        [-40, 0.42],
      ],
      [
        [
          [-44.9, 0.97],
          [-43.62, 2.87],
          [-42.21, 2.73],
          [-41.29, 0.94],
        ],
      ],
      1.76,
    )
    c.tube('dark', [0, 3.86, -1], 1.13, 3.66, 'x')
  } else if (id === 'famas') {
    // A single raised carrying loop spans nearly the full bullpup body.
    c.swell(
      'trim',
      [
        [-38, 1.15, 0.88, 0.18],
        [-36, 1.92, 1.87, 0.12],
        [-29, 2.5, 2.66, -0.16],
        [-16.1, 2.62, 2.9, -0.41],
        [-8.23, 2.57, 2.48, -0.31],
        [5.16, 2.55, 2.38, -0.16],
        [15, 2.61, 2.97, -0.38],
      ],
      0.69,
    )
    c.pierced(
      'dark',
      [
        [-34, 1.23],
        [-29.16, 6.6],
        [-26.82, 7.17],
        [1.81, 7.17],
        [6.76, 2.23],
        [4.28, 0.14],
        [-30.4, 0.62],
      ],
      [
        [
          [-28.46, 2.38],
          [-25.93, 5.51],
          [-2.63, 5.6],
          [0.26, 2.37],
        ],
      ],
      2.61,
      0,
      0.26,
    )
    c.swell(
      'shell',
      [
        [-30.38, 1.41, 0.48, 6.58],
        [-27, 1.74, 0.61, 6.84],
        [2.28, 1.62, 0.71, 6.94],
        [4.32, 1.33, 0.58, 5.82],
      ],
      0.61,
    )
    c.tube('dark', [0, 3.49, -15.31], 0.68, 3.89, 'x')
    for (const side of [-1, 1]) {
      c.tube('dark', [side * 1.99, 1.12, -29.66], 0.57, 16.78)
      c.tube('shell', [side * 1.99, 1.12, -36.92], 0.74, 2.12)
      c.tube('metal', [side * 2.52, 1.12, -24.68], 0.4, 0.45, 'x')
      c.profile(
        'shell',
        [
          [-29.94, 6.32],
          [-29.45, 8.48],
          [-28.24, 8.19],
          [-26.4, 6.47],
        ],
        0.27,
        side * 0.98,
      )
      c.profile(
        'dark',
        [
          [-3.14, 6.96],
          [-2.11, 8.41],
          [0.19, 8.49],
          [1.42, 6.87],
        ],
        0.45,
        1.31 * side,
      )
    }
    c.ring('shell', [0, 8.06, -0.39], 0.59, 0.195)
    c.wire('trim', 0.81, [
      [0, -2.14, -16.43],
      [0, -4.25, -13.51],
      [0, -6.15, -7.72],
      [0, -6.92, -3.11],
      [0, -9, -0.91],
    ])
  } else {
    // Vented fore-end. Cut the slots through each sidewall to show the
    // dark, cylindrical liner underneath at oblique viewing angles.
    c.turned('dark', 0.37, [
      [front, 1.51],
      [-18.05, 1.76],
    ])
    const slots: [number, number][][] = []
    for (let z = front + 1.61; z < -20.53; z += 3.39)
      slots.push([
        [z, 0],
        [z + 0.36, 1.31],
        [z + 2.74, 1.31],
        [z + 2.46, 0],
      ])
    for (const s of [-1, 1])
      c.pierced(
        'shell',
        [
          [front, -1.15],
          [front + 0.82, 1.83],
          [-16.81, 1.77],
          [-16.42, -1.61],
        ],
        slots,
        0.27,
        s * w,
        0.104,
      )
    c.swell(
      'trim',
      [
        [front + 0.58, 1.6, 0.68, -1.24],
        [front + 2.67, 1.97, 0.91, -1.36],
        [-22.44, w, 0.99, -1.44],
        [-16.83, w * 0.92, 0.66, -1.26],
      ],
      0.67,
    )
    const limit = id === 'm249' ? -20.2 : 1.55
    c.swell(
      'dark',
      [
        [front + 0.45, 1.22, 0.48, 1.98],
        [limit, 1.21, 0.47, 2.29],
      ],
      0.51,
    )
    for (let z = front + 0.92; z < limit; z += 1.51)
      c.block('shell', [0, 2.69 + 0.0062 * z, z], [2.66, 0.47, 0.88], 0, 0)
  }
  for (const s of [-1, 1]) {
    c.block('dark', [s * (w + 0.19), 1.01, -8.86], [0.27, 1.59, 9.37], 0, 0.123)
    c.block('metal', [s * (w + 0.34), 0.16, -8.89], [0.17, 0.16, 9.42], 0, 0)
  }
}

// A short reflex tube on AKR and a longer bell on the M16 share mounts,
// but use different silhouettes, rim depths and glass tints.
function optic(c:Sculpt, ak:boolean) {
  const y=ak?7.3:6.68, eye=ak?-2.94:-1.3
  const base=ak?4.02:2.99
  c.profile('dark',[[-13,base],[-4,base],[-4,base+0.85],[-6,y-0.81],[-11,y-0.81],[-13,base+0.84]],3.06)
  c.turned('dark',y,ak?[
    [-15.7,1.97],[-15.46,2.16],[-13,2.16],[-12.6,1.81],[-5,1.81],[-4.7,2.04],[eye,2.04]
  ]:[
    [-19,2.33],[-18.7,2.58],[-16,2.58],[-11.3,1.49],[-4.3,1.49],[-3.9,1.96],[eye,1.96]
  ])
  c.turned('lens',y,[[eye-0.03,1.71],[eye+0.1,1.58],[eye+0.17,0.18]])
  c.tube('shell',[0,y,eye+0.16],2.06,0.21,'z',24)
  c.turned('lens',y,[[eye+0.27,1.6],[eye+0.36,1.4],[eye+0.41,0.18]])
  c.ring('dark',[0,y,eye+0.42],1.84,0.29)
  for(const z of [-10.8,-6.05]) c.tube('shell',[0,y,z],ak?1.99:1.75,0.52,'z',20)
  c.tube('shell',[0,y+1.91,-8.51],1.09,1.19,'y',18)
  c.tube('dark',[0,y+2.48,-8.51],1.16,0.32,'y',18)
  c.tube('shell',[-1.85,y,-8.51],1.09,1.35,'x',18)
  c.tube('dark',[-2.55,y,-8.51],1.16,0.36,'x',18)
  for(const x of [-1.6,1.6])for(const z of [-11.6,-5.11])
    c.tube('metal',[x,base+0.56,z],0.33,0.31,'x')
}
function sights(c: Sculpt, id: string, front: number, h: number) {
  const classic = id === 'akr12', carry = id === 'm4a1'
  const y = classic ? 5.1 : carry ? h + 3.85 : h + 2.66
  if (carry) {
    c.pierced('shell',[[-17,h-0.11],[-16,y-0.36],[-14,y+0.11],[-1,y+0.11],[1,h+1.22],[2,h-0.1]],
      [[[-14.64,h+0.46],[-14.33,y-0.9],[-3.61,y-0.9],[-3.36,h+0.46]]],2.12,0,0.11)
    for (const z of [-14.45,-3.44]) c.tube('metal',[0,h+0.31,z],0.61,3.27,'x')
    c.ring('dark',[0,y+0.45,-1.7],0.66,0.235)
  } else if(classic || id==='m16'){
    optic(c,classic)
  } else {
    c.profile(
      'dark',
      [
        [-4, h - 0.41],
        [0.36, h - 0.41],
        [0.19, y - 0.68],
        [-2.8, y - 0.68],
      ],
      2.53,
    )
    c.ring('dark', [0, y, -0.6], 0.79, 0.265)
    c.tube('metal', [0, y - 1, -1.23], 0.61, 3.45, 'x')
    for (const s of [-1, 1])
      c.block(
        'shell',
        [s * 1.33, y - 0.24, -1.13],
        [0.4, 2.23, 1.65],
        -0.31,
        0.13,
      )
  }
  c.tube('shell', [0, 0.62, front], 1.18, 2.22)
  c.profile(
    'dark',
    [
      [front - 1, 1],
      [front - 0.42, y - 0.72],
      [front + 0.65, y - 0.72],
      [front + 2.8, 1],
      [front + 1.6, 1],
      [front + 0.38, y - 1.51],
      [front, 1],
    ],
    1.25,
  )
  if (id === 'm16' || id === 'm4' || carry) {
    // Split ears on the post leave the tip visible against the sky.
    for (const side of [-1, 1]) {
      c.profile(
        'dark',
        [
          [front - 0.68, y - 1.09],
          [front - 0.64, y + 0.74],
          [front + 0.16, y + 0.83],
          [front + 0.75, y - 0.82],
        ],
        0.29,
        0.74 * side,
        0.045,
      )
      c.tube('shell', [side * 0.82, 1.11, front + 0.16], 0.35, 0.49, 'x', 10)
    }
    c.tube('shell', [0, 0.76, front + 2.7], 1.22, 1.26)
    c.wire('dark', 0.15, [
      [0, 1.48, front + 2.97],
      [0, 2.16, front + 3.46],
      [0, y - 0.92, front + 0.25],
    ])
  } else c.ring('shell', [0, y, front], 1.09, 0.22)
  c.block('dark', [0, y - 0.62, front], [0.28, 1.45, 0.42], 0, 0)
  c.block('metal', [0, y + 0.04, front], [0.32, 0.19, 0.49], 0, 0)
}

function magazine(c: Sculpt, id: string) {
  const drum = id === 'm249'
  const curved = id === 'akr12' || id === 'galil'
  const depth = drum ? 5 : 3.23,
    w = drum ? 4 : 1.67
  const stanag = id === 'm4' || id === 'm4a1' || id === 'm16'
  const length = curved ? 14.1 : drum ? 9.8 : stanag ? 13.05 : 10.83
  const sweep = curved
    ? -5.5
    : stanag
      ? -2.91
      : drum
        ? 0.02
        : id === 'famas'
          ? 0.51
          : 1.34
  const path = (t: number) =>
    sweep * (curved || stanag ? t * (0.25 + 0.75 * t) : t)
  const sections: Section[] = [-0.12, 0.2, 0.4, 0.6, 0.81, 1].map((t) => [
    length * t,
    w,
    depth,
    path(t),
  ])
  c.form(drum ? 'trim' : 'dark', sections, 0.155)
  for (const sign of [-1, 1]) {
    for (let j = -1; j <= 1; j++) {
      const points: [number, number][] = []
      for (const i of [1, 2, 3, 4, 5, 6]) {
        const t = i * 0.143
        points.push([t * length, path(t) + j * depth * 0.52])
      }
      const back = points
        .slice()
        .reverse()
        .map(([z, y]): [number, number] => [z, y + 0.32])
      c.profile('shell', [...points, ...back], 0.115, sign * w, 0.051)
    }
  }
  for (const t of [0.09, 0.94, 1])
    c.block(
      t === 1 ? 'shell' : 'dark',
      [0, path(t), length * t],
      [2 * w + 0.28, depth * 2 + 0.21, t === 1 ? 0.49 : 0.27],
      0,
      0.06,
    )
  const mag = c.finish('magazine-surface')
  if (drum) {
    // Batch seven identical links by finish around the feed arc. This
    // preserves link order for the per-material draw ranges at low ammo.
    const links = new Sculpt(c.palette)
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * Math.PI * 0.57,
        x = -5.37 * Math.sin(a),
        z = -5.33 * Math.cos(a)
      links.tube('lens', [x, -0.49, z], 0.61, 5.63, 'y')
      links.block('dark', [x, -0.11, z], [1.94, 1.6, 0.7], 0, 0.22)
      links.tube('metal', [x, -3.29, z], 0.47, 1.32, 'y')
      links.tube('dark', [x, 0.62, z], 0.66, 0.96, 'y')
      links.tube('dark', [x, 2.18, z], 0.26, 0.36, 'y')
    }
    const belt = links.finish('belt')
    belt.position.set(-3.2, 0, 0.78)
    mag.add(belt)
  }
  const parent = new T.Group()
  parent.name = 'mag'
  parent.position.set(0, -2.43, id === 'famas' ? 11.6 : -10.69)
  mag.rotateX(Math.PI / 2)
  parent.add(mag)
  return { mag: parent, contact: [0, -length * 0.58, path(0.58)] as Point }
}
export function rifleProp(id: string): HeldArtProp | null {
  const d = designs[id]
  if (!d) return null
  const { length, width, height: h } = d
  const w = width * 0.77,
    nose = -length,
    ak = id === 'akr12',
    silent = id === 'm4a1',
    carry = id === 'famas'
  const p: Palette = {
    shell: ak ? 0x36393d : d.shell,
    dark: 0x1b2026,
    metal: 0x67696b,
    trim: d.trim,
    lens: id === 'm249' ? 0xc89642 : id === 'akr12' ? 0x452a24 : 0x183f4e,
  }
  const c = new Sculpt(p, id === 'galil'),
    bolt = new Sculpt(p)
  const front = ak
    ? -39
    : silent
      ? -39
      : id === 'm16'
        ? -49
        : id === 'm4'
          ? -40
          : Math.max(-46, nose + 10)
  stock(c, id, d)
  const lip = -4.24
  if (!carry) {
    c.profile(
      'shell',
      [
        [4, 0.81],
        [-18, 0.81],
        [-18, -1.34],
        [-14, -1.85],
        [-13.7, lip + 0.45],
        [-7.55, lip],
        [-6.71, -2.14],
        [-2.72, -1.95],
        [1.84, -2.46],
        [3.68, -1.39],
      ],
      2 * w,
      0,
      0.19,
    )
    c.block(
      'dark',
      [0, lip + 0.27, -10.65],
      [w * 2 + 0.58, 0.42, 6.54],
      0.06,
      0.105,
    )
  }
  if (ak || id === 'galil' || id === 'm16' || id === 'm4' || id === 'm4a1') {
    c.turned('shell', h - 1.42, [
      [-19, w * 0.65],
      [-16.8, w * 0.89],
      [1.4, w * 0.89],
      [3.83, w * 0.77],
      [4.5, w * 0.56],
    ])
    for (const z of [-16, -4, 1.45])
      c.tube('dark', [0, h - 1.42, z], w * 0.92, 0.28, 'z', 24)
  } else {
    c.form(
      'shell',
      [
        [-18, w * 0.89, h * 0.48, h * 0.49],
        [-16, w * 0.99, h * 0.57, h * 0.51],
        [-5, w * 1.02, h * 0.55, h * 0.52],
        [-2, w * 1.03, h * 0.59, h * 0.57],
        [2.45, w * 0.88, h * 0.55, h * 0.55],
        [4.53, w * 0.76, h * 0.42, h * 0.51],
      ],
      0.49,
    )
  }
  // Loft the backstrap around the glove, with the palm swell at the heel.
  const grip = new Sculpt(p)
  grip.form(
    'dark',
    [
      [0.94, 1.47, 2.38, 0.22],
      [2.72, 1.68, 2.42, 0.12],
      [4.47, 1.56, 2.29, 0.43],
      [7.83, 1.74, 2.39, 1.58],
      [11.3, 1.91, 2.65, 2.72],
      [12.15, 1.75, 2.41, 2.92],
    ],
    0.61,
  )
  grip.form(
    'trim',
    [
      [3.47, 1.61, 1.47, 0.31],
      [6.79, 1.81, 1.64, 1.25],
      [10.61, 1.98, 1.73, 2.29],
    ],
    0.59,
  )
  grip.form(
    'dark',
    [
      [11.55, 1.93, 2.56, 2.79],
      [12.28, 1.88, 2.53, 2.91],
    ],
    0.43,
  )
  c.append(grip, Math.PI / 2)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++)
      c.block(
        'dark',
        [s * (1.71 + i * 0.037), -5.7 - i * 0.59, 1 + i * 0.16],
        [0.09, 0.135, 1.75],
        -0.09,
        0,
      )
    for (const z of [-15.6, -13, -6.12, -0.2, 2.52]) {
      c.tube('dark', [s * (w + 0.12), -0.82, z], 0.41, 0.2, 'x')
      c.tube('metal', [s * (w + 0.24), -0.82, z], 0.242, 0.081, 'x')
      c.block(
        'dark',
        [s * (w + 0.285), -0.82, z],
        [0.025, 0.09, 0.38],
        -0.78,
        0,
      )
    }
    c.profile(
      'dark',
      [
        [-12.68, -1],
        [-11.3, -1.61],
        [-8.55, -1.61],
        [-8.37, -0.76],
        [-12.3, -0.56],
      ],
      0.13,
      s * (w + 0.12),
    )
    c.block('metal', [s * (w + 0.23), -0.2, -9.88], [0.032, 0.087, 2.8], 0, 0)
    c.block(
      'shell',
      [s * (w + 0.37), -0.54, -1.06],
      [0.42, 0.51, 2.66],
      0.31,
      0.1,
    )
    c.tube('dark', [s * (w + 0.41), -0.86, -0.11], 0.45, 0.52, 'x')
  }
  bow(c)
  c.tube('dark', [0, 0.62, (nose - 14) / 2], 0.84, length - 14, 'z', 20)
  if (ak) {
    // Flat dust cover with a continuous notched rail and a rear hinge.
    c.form(
      'shell',
      [
        [-17, 1.98, 1.63, 1.98],
        [-15, 2.04, 1.72, 1.97],
        [1.5, 2, 1.69, 1.93],
        [3.5, 1.95, 1.38, 1.66],
        [4.32, 1.68, 1.03, 1.66],
      ],
      0.69,
    )
    c.form(
      'dark',
      [
        [-19, 1.21, 0.47, 3.71],
        [1.84, 1.21, 0.47, 3.71],
      ],
      0.26,
    )
    for (let z = -18.7; z < 1.6; z += 1.16)
      c.block('shell', [0, 4.29, z], [2.68, 0.44, 0.69], 0, 0)
    c.profile(
      'dark',
      [
        [-1.14, 3.21],
        [-0.41, 4.96],
        [1.2, 5.1],
        [3.32, 3.1],
      ],
      2.61,
    )
    c.tube('shell', [0, 4.21, 0.55], 0.36, 3.1, 'x')
    for (let z = -37; z < -22; z += 1.33)
      c.block('shell', [0, 3.42, z], [2.45, 0.53, 0.83], 0, 0)
    for (const sign of [-1, 1])
      for (const y of [-1.32, -0.71, -0.1])
        c.block(
          'shell',
          [sign * 2.41, y, -30.45],
          [0.24, 0.33, 13.43],
          0,
          0.056,
        )
    c.block('dark', [0, 2.05, 4.23], [1.61, 1.16, 0.71], 0, 0.15)
    c.block('metal', [0, 2.42, 4.62], [1.31, 0.18, 0.12], 0, 0)
    c.tube('dark', [0, 2.16, -31.58], 1.16, 19.65)
    c.profile(
      'shell',
      [
        [-44, 0.73],
        [-41.06, 3.41],
        [-38, 3.42],
        [-38.8, 0.89],
      ],
      2.42,
    )
    c.form(
      'trim',
      [
        [-39, 1.97, 1.24, -0.56],
        [-37.4, 2.33, 1.71, -0.68],
        [-34, 2.45, 1.78, -0.67],
        [-25, 2.44, 1.91, -0.6],
        [-22.4, 2.27, 1.65, -0.48],
        [-21.2, 2.11, 1.32, -0.4],
      ],
      0.39,
    )
    c.form(
      'trim',
      [
        [-37.7, 1.45, 0.91, 2.01],
        [-36.5, 1.84, 1.18, 2.09],
        [-24, 1.89, 1.19, 2.1],
        [-23, 1.67, 0.96, 2.05],
      ],
      0.59,
    )
    for (const z of [-38.66, -22.09])
      c.form(
        'dark',
        [
          [z - 0.52, 2.22, 2.66, 0.47],
          [z + 0.52, 2.22, 2.66, 0.47],
        ],
        0.39,
      )
    for (const s of [-1, 1]) {
      c.profile(
        'dark',
        [
          [-36, 0.83],
          [-34, 1.38],
          [-25, 1.31],
          [-24, 0.74],
        ],
        0.19,
        1.93 * s,
        0.12,
      )
      for (let j = 0; j < 3; j++)
        c.block(
          'dark',
          [s * 2.15, 1.18, -33.5 + j * 3.65],
          [0.21, 0.82, 2.51],
          0,
          0.1,
        )
      c.block('dark', [s * 2.13, 0.53, -6.2], [0.16, 0.74, 12.41], 0, 0.08)
      c.block('metal', [s * 2.24, 0.11, -7], [0.08, 0.088, 12.62], 0, 0)
    }
    c.tube('shell', [0, -0.8, -48], 0.186, 17)
  } else {
    forearm(c, id, front, w)
  }
  for (const s of [-1, 1]) {
    const x = s * (w + (ak ? 0.31 : 0.38))
    bolt.block(
      'metal',
      [x, ak ? 0.69 : 1.04, -10.9],
      [0.16, ak ? 0.38 : 0.93, 4.91],
      0,
      0.04,
    )
    bolt.block(
      'dark',
      [x + s * 0.15, ak ? 0.69 : 1.04, -10.3],
      [0.33, 0.37, 2.22],
      0,
      0,
    )
  }
  bolt.tube('dark', [-w - 1.11, 1, -11], 0.39, 1.78, 'x')
  bolt.tube('shell', [-w - 1.99, 1, -11], 0.63, 0.65, 'x')
  // Wraparound plates, fluted cooling jacket and repeated ridges are
  // silhouette details rather than paint marks on a box.
  if (id === 'm4' || id === 'm4a1' || id === 'm16') {
    for (const z of [front + 1, -18.68, -17.38])
      c.tube('dark', [0, 0.36, z], w * 1.27, 0.85, 'z', 24)
    for (const s of [-1, 1]) {
      c.profile(
        'shell',
        [
          [-7.22, 0.19],
          [-6.61, 1.98],
          [-4.86, 2.18],
          [-3.72, 0.38],
        ],
        0.29,
        s * (w + 0.45),
        0.09,
      )
      c.profile(
        'shell',
        [
          [-0.4, 0.15],
          [1.35, 1.95],
          [3.43, 1.71],
          [2.56, 0.31],
        ],
        0.54,
        s * w,
        0.12,
      )
      c.block(
        'dark',
        [s * (w * 0.98), h - 0.29, 2.67],
        [1.79, 0.65, 1.03],
        -0.05,
        0.14,
      )
      for (let j = 0; j < 5; j++)
        c.block(
          'shell',
          [s * (w + 0.81), h - 0.39 + 0.089 * j, 2.66],
          [0.12, 0.038, 0.9],
          0,
          0,
        )
    }
  } else if (id === 'm249') {
    c.form(
      'trim',
      [
        [-23, 2.45, 1.04, 2.79],
        [-19, 3.07, 1.23, 3.05],
        [-5, 3.05, 1.11, 3.06],
        [-1, 2.55, 0.97, 2.67],
      ],
      0.35,
    )
    for (const s of [-1, 1]) c.tube('dark', [s * 1.89, -2.27, -39], 0.53, 22)
    for (let j = 0; j < 8; j++)
      c.block('dark', [0, 4.19, -17 + j * 1.22], [5, 0.32, 0.56], 0, 0)
    c.wire('dark', 0.64, [
      [2.5, 2.13, -14],
      [4.92, 6.35, -15],
      [6.33, 6.42, -27],
      [3.72, 3.8, -28],
      [1.68, 1.58, -24],
    ])
    c.tube('trim', [6.21, 6.34, -21], 0.95, 9.33)
  } else if (id === 'famas') {
    c.swell(
      'trim',
      [
        [3.56, 2.28, 1.78, 0.74],
        [5.9, 2.67, 2.56, 0.81],
        [8, 2.82, 2.63, 0.88],
        [14.93, 2.74, 2.58, 0.74],
        [16.49, 2.63, 2.43, 0.32],
      ],
      0.71,
    )
    for (const sign of [-1, 1]) {
      c.wire('dark', 0.091, [
        [sign * 2.52, 1.4, 4],
        [sign * 2.82, 1.31, 8],
        [sign * 2.74, 1.14, 14.4],
      ])
      c.tube('shell', [sign * 2.78, 0.32, 13.21], 0.52, 0.23, 'x')
      c.tube('metal', [sign * 2.9, 0.32, 13.21], 0.25, 0.04, 'x')
    }
  }
  if (!carry) sights(c, id, ak ? -53 : front - 1, h)
  if (silent) {
    c.turned('dark', 0.62, [
      [nose, 1.39],
      [nose + 0.38, 1.71],
      [-50, 1.71],
      [-48, 1.6],
      [-47, 1.22],
    ])
    for (let i = 0; i < 13; i++)
      c.tube('trim', [0, 0.62, -63 + i], 1.745, 0.4, 'z', 20)
    for (const z of [-63, -52, -49])
      c.tube('shell', [0, 0.62, z], 1.75, 0.39, 'z', 20)
  } else {
    c.turned('shell', 0.62, [
      [nose, 1.03],
      [nose + 0.23, 1.22],
      [nose + 3.92, 1.22],
      [nose + 4.26, 0.9],
    ])
    c.tube('dark', [0, 0.62, nose - 0.025], 0.75, 0.08)
    for (let i = 0; i < 3; i++)
      c.block(
        'dark',
        [0, 0.62, nose + 0.77 + i * 0.95],
        [2.49, 0.74, 0.43],
        0,
        0,
      )
  }
  const body = c.finish(id)
  body.add(bolt.finish('bolt'))
  const { mag, contact: magContact } = magazine(new Sculpt(p), id)
  body.add(mag)
  const reach = ak
    ? -27.6
    : id === 'm16'
      ? -33.2
      : carry
        ? -23.84
        : silent
          ? -30.66
          : id === 'm249'
            ? -33.55
            : id === 'galil'
              ? -29.62
              : -28.32
  return {
    body,
    muzzle: [0, 0.62, nose],
    support: [0, -0.55, reach],
    primary: [0, -6.8, 1.3],
    magContact,
  }
}
