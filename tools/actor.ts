import {
  box,
  loft,
  rod,
  group,
  mat,
  black,
  rubber,
  cloth,
  thread,
  sand,
  blue,
  skin,
  leather,
  type Obj,
} from './mesh'
const lens = mat('glass', 0x28414c, 0.69, 0.19)
export function actor(p: Obj, ct: boolean) {
  const suit = ct ? blue : sand
  const hips = group(p, 'hips', 0, 92)
  loft(hips, blue, [
    [-9, 15, 10],
    [-3, 18, 12],
    [9, 16, 11],
  ])
  loft(hips, rubber, [
    [4, 17, 12],
    [9, 17, 12],
  ])
  const spine = group(hips, 'spine', 0, 9)
  loft(spine, suit, [
    [0, 15, 10],
    [14, 17, 12],
    [34, 21, 13],
    [44, 23, 11],
    [50, 10, 8],
    [54, 7, 7],
  ])
  loft(
    spine,
    cloth,
    [
      [6, 18, 14],
      [10, 19, 15],
      [33, 21, 15],
      [39, 17, 14],
      [41, 13, 12],
    ],
    16,
    0.58,
  )
  for (let i = 0; i < 5; i++) {
    box(spine, leather, 0, 14 + i * 4, 15, 33, 2, 1.3)
    box(spine, cloth, (i - 2) * 6.86, 16, 18, 6.6, 17, 5, 1.55)
    box(spine, leather, (i - 2) * 6.86, 21, 21, 6.6, 5, 1.48)
  }
  if (ct) {
    box(spine, black, 13, 33, 14, 7, 13, 5, 1)
    rod(spine, black, 15, 44, 14, 0.64, 13, 'y')
  }
  const head = group(spine, 'head', 0, 50, 1)
  loft(
    head,
    rubber,
    [
      [-3, 7, 7],
      [3, 7, 8],
      [5, 7, 10, 0, 2],
      [13, 9, 10.6],
      [20, 9, 10],
      [25, 7, 9],
      [27, 4, 6],
      [28, 1, 1],
    ],
    18,
  )
  box(head, skin, 0, 15, 9.43, 14, 4.52, 2.4, 1.19)
  box(head, rubber, 0, 11, 10, 5.5, 6, 5, 2)
  if (ct)
    loft(head, leather, [
      [17, 11, 13],
      [22, 11, 13],
      [27, 9, 11],
      [30, 5, 6],
      [31, 2, 3],
    ])
  for (const s of [-1, 1]) {
    box(head, black, 3.8 * s, 15, 10.72, 3, 0.94, 1)
    if (ct) {
      box(head, lens, s * 4.77, 15, 11, 9.64, 6.3, 4, 1.8)
      box(head, cloth, 10 * s, 13, 0, 4, 10, 9, 2)
    }
    const side = s < 0 ? 'L' : 'R'
    box(hips, cloth, s * 17, 4, 4, 7, 12, 10, 1.5)
    box(spine, cloth, s * 12, 43, 7, 7, 11, 11, 2.2)
    const thigh = group(hips, side + 'Thigh', 9 * s)
    loft(thigh, blue, [
      [-44, 5.8, 6],
      [-39, 6.52, 7],
      [-34, 7.36, 8],
      [-32, 6.9, 7.5],
      [-29, 7.7, 8.5],
      [-13, 8.5, 10],
      [-3, 8.81, 10.42],
      [3, 8, 9],
    ])
    box(thigh, blue, s * 7, -22, 0, 5, 17, 13, 1.9)
    const shin = group(thigh, side + 'Shin', 0, -43)
    loft(shin, blue, [
      [-35, 5, 5],
      [-29, 6, 6],
      [-24, 6.86, 6.81],
      [-14, 6, 7, 0, -1],
      [-9, 6.5, 7],
      [-5, 6, 6],
      [-1, 6.53, 7],
      [3, 6, 6],
    ])
    if (ct) box(shin, rubber, 0, -2, 6, 12, 15, 6, 2.8)
    const foot = group(shin, side + 'Boot', 0, -39)
    loft(
      foot,
      leather,
      [
        [-10, 6, 13, 0, 5],
        [-7, 6, 14, 0, 5],
        [-3, 6, 13, 0, 5],
        [0, 6, 8, 0, 1],
        [9, 6, 7],
        [12, 6, 6],
      ],
      12,
      0.65,
    )
    for (let i = 0; i < 4; i++)
      box(foot, black, 0, i * 2, 8 - i * 0.44, 9, 0.83, 2)
    const arm = group(spine, side + 'Arm', s * 21, 39)
    loft(arm, suit, [
      [-32, 5, 5],
      [-25, 6, 7],
      [-22, 7, 7],
      [-19, 6, 6],
      [-17, 7, 7],
      [-9, 8, 8],
      [1, 8, 8],
      [6, 6, 6],
      [8, 3, 3],
    ])
    const fore = group(arm, side + 'Fore', 0, -31)
    loft(fore, ct ? suit : skin, [
      [-26, 4, 4],
      [-20, 4.33, 4.6],
      [-10, 6, 6],
      [-5, 6, 6],
      [2, 5, 5],
    ])
    loft(fore, suit, [
      [-6, 6, 6],
      [-5, 7, 7],
      [0, 7, 7],
      [1, 6, 6],
    ])
    const fist = group(fore, side + 'Fist', 0, -25)
    loft(fist, rubber, [
      [-11, 3, 3],
      [-8, 4, 5],
      [-4, 4, 5],
      [2, 4, 4],
    ])
    for (let j = 0; j < 4; j++)
      rod(fist, leather, 2, -3 - j * 2, 2, 1.23, 6, 'x', 7)
  }
}
