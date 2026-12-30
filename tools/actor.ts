import * as T from 'three'
import {
  box,
  line,
  steel,
  loft as baseLoft,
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
const lens = mat('glass', 0x162732, 0.8, 0.24),
  slate = mat('slate', 0x303b42, 0.2),
  canvas = mat('canvas', 0x73644d),
  umber = mat('umber', 0x452817),
  orange = mat('stripe', 0xb97439),
  ice = mat('patch', 0x879a9a),
  ivory = mat('ivory', 0xe3dbc6),
  ctTrousers = mat('npc-trousers-ct', 0x343b3c),
  tTrousers = mat('npc-trousers-t', 0x69634f),
  ctJacket = mat('npc-jacket-ct', 0x39464a),
  tJacket = mat('npc-jacket-t', 0x948875),
  ctCarrier = mat('npc-carrier-ct', 0x3e4543),
  tCarrier = mat('npc-carrier-t', 0x786952),
  trimCloth = mat('npc-seam',0x53514b)

// The articulated rig retains its original pivots. These custom, asymmetrical
// ring surfaces describe cloth volume and folds instead of separate stacked
// cylinders. Keep the seam normals continuous and outward-facing.
const clothMats = new Set([ctTrousers,tTrousers,ctJacket,tJacket,ctCarrier,tCarrier])
function loft(p: Obj, m: typeof cloth, rows: number[][], n = 20, power = 1) {
  const sorted = rows[0][0] > rows.at(-1)![0] ? [...rows].reverse() : rows
  if (!clothMats.has(m)) return baseLoft(p,m,sorted,n,power)
  const section = Math.max(20,n), positions:number[] = [], uv:number[]=[], indices:number[]=[]
  const height = sorted.at(-1)![0]-sorted[0][0]
  const y0=sorted[0][0], y1=sorted.at(-1)![0]
  const rings:number[][]=[]
  for(let j=0;j<sorted.length-1;j++){
    const a=sorted[j],b=sorted[j+1]; const subdivisions=Math.max(2,Math.ceil((b[0]-a[0])/2.3))
    for(let k=0;k<subdivisions;k++){const t=k/subdivisions; rings.push(Array.from({length:5},(_,i)=>(a[i]||0)*(1-t)+(b[i]||0)*t))}
  }
  rings.push(sorted.at(-1)!)
  rings.unshift([y0,0.001,0.001,...sorted[0].slice(3)])
  rings.push([y1,0.001,0.001,...sorted.at(-1)!.slice(3)])
  for(let j=0;j<rings.length;j++){
    const [y,w,d,x=0,z=0]=rings[j],f=(y-y0)/height
    const envelope=(Math.sin(Math.PI*f)**0.4)
    for(let i=0;i<=section;i++){
      const a=i/section*Math.PI*2, cs=Math.cos(a),sn=Math.sin(a)
      const wrinkle=(0.026*Math.sin(5*a+11*f)+0.029*Math.sin(2*a-27*f)+0.018*Math.cos(8*a+19*f))*envelope
      const s=(a:number)=>Math.sign(a)*Math.abs(a)**power
      positions.push(x+w*s(cs)*(1+wrinkle),y,z+d*s(sn)*(1+wrinkle))
      uv.push(i/section,f)
      if(j&&i<section){const v=j*(section+1)+i;indices.push(v-section-1,v,v+1,v+1,v-section,v-section-1)}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals()
  // Average paired seam normals so there is no visible artificial longitudinal stripe.
  const normal=g.getAttribute('normal');for(let j=0;j<rings.length;j++){const a=j*(section+1),b=a+section;const v=new T.Vector3().fromBufferAttribute(normal,a).add(new T.Vector3().fromBufferAttribute(normal,b)).normalize();normal.setXYZ(a,v.x,v.y,v.z);normal.setXYZ(b,v.x,v.y,v.z)}
  const obj=new T.Mesh(g,m);p.add(obj);return obj
}

export function actor(p: Obj, ct: boolean) {
  const suit = ct ? ctJacket : tJacket, trousers=ct ? ctTrousers : tTrousers, carrier=ct ? ctCarrier : tCarrier
  const hips = group(p, 'hips', 0, 92)
  loft(hips, trousers, [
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
    carrier,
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
    box(spine, leather, 0, 14 + i * 4, 15, 33, 1.3, 0.9)
    box(spine, carrier, (i - 2) * 6.86, 16, 18, 6.45, 16, 3.8, 1.8)
    box(spine, leather, (i - 2) * 6.86, 21, 21, 6.45, 4.5, 1.1)
  }
  if (ct) {
    box(spine, black, 13, 33, 14, 7, 13, 5, 1)
    rod(spine, black, 15, 44, 14, 0.64, 13, 'y')
  }
  // Distinct plate carriers, harness, rank tabs and fabric folds.
  const web = ct ? slate : canvas
  const mark = ct ? ice : orange
  box(hips, black, 0, 6, 12, 8, 4.9, 1.9, 0.6)
  box(hips, web, 0, 6, 13, 5.4, 2.4, 0.62)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      box(
        hips,
        web,
        s * (6.5 + i * 3.1),
        6,
        11.51 - i * 0.94,
        1.49,
        5.53,
        1.36,
        0.41,
      )
    box(spine, web, s * 12, 39, 11, 6.52, 17.4, 6.39, 1.95).rotation.x = -0.26
    box(spine, black, s * 12, 38, 15.2, 6.91, 4.1, 1.65, 0.42)
    box(spine, thread, s * 12, 38, 16, 5.43, 1.49, 0.62)
    for (let i = 0; i < 4; i++)
      box(spine, web, s * 17.76, 12 + i * 4.86, 7, 3.8, 2.93, 10, 0.64)
  }
  box(spine, black, 0, 35, 15, 16, 7, 1.36, 0.78)
  for (let i = -1; i < 2; i++)
    box(spine, mark, i * 3.24, 35, 15.84, 1.76, 4.29, 0.34).rotation.z = -0.42
  for (let i = -2; i <= 2; i++) {
    box(spine, web, i * 6.86, 16, 21.19, 1.87, 10, 1.27)
    rod(spine, black, i * 6.86, 17.61, 21.92, 0.59, 0.56)
  }
  if (ct) {
    loft(spine, slate, [
      [42, 12, 12],
      [46, 13, 12],
      [51, 10, 9],
      [53, 9, 8],
    ])
    for (let i = 0; i < 4; i++)
      box(spine, rubber, 13, 31 + i * 1.35, 16.53, 5, 0.65, 0.56)
    line(spine, black, 0.42, [13, 37, 14], [16, 47, 8], [9, 51, -1], [9, 61, 0])
  } else {
    for (let i = 0; i < 4; i++) {
      const scarf = loft(spine, i % 2 ? umber : canvas, [
        [-2, 11, 11],
        [0, 13.2, 13.66],
        [2, 12, 12.41],
        [3, 9, 9],
      ])
      scarf.rotation.z = i % 2 ? 0.18 : -0.19
      scarf.position.y = 43 + i * 2.15
      scarf.position.z = 2
    }
  }
  // The player often follows teammates: their rear silhouette needs a
  // fitted carrier, not a featureless rounded vest. Details are deliberately
  // flat and stitched to the fabric rather than a giant separate backpack.
  box(spine, carrier, 0, 24, -14.6, 28.5, 28, 2.5, 2.4)
  for(const height of [13,19,25,31,37]){
    box(spine, web, 0, height, -16.12, 24.7, 1.7, 0.6, 0.26)
    for(const side of [-1,1]) for(const x of [3.8,8.1,11.3])
      box(spine,trimCloth,side*x,height,-16.55,0.22,1.65,0.22,0.06)
  }
  for(const side of [-1,1]){
    line(spine,web,1.0,[side*13.8,10,-10.8],[side*14.1,26,-13],[side*12.7,39,-13.1],[side*10.4,45,-8])
    box(spine,carrier,side*10.2,12,-16.3,6.1,8.9,2.4,1.1)
  }
  box(spine,trimCloth,0,38,-16.3,10.2,3.8,0.9,0.42)
  for(const x of [-3.1,-1.05,1.05,3.1])box(spine,mark,x,38,-16.82,0.55,2.4,0.2,0.07)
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
  // Sculpted nose bridge and lower face covering.
  loft(
    head,
    rubber,
    [
      [4, 3.8, 1.4, 0, 9.3],
      [6, 5.9, 2.4, 0, 9.4],
      [10, 6.1, 2.9, 0, 9.1],
      [12, 4.4, 2.76, 0, 9.8],
      [14, 1.3, 1.67, 0, 10.2],
      [15.4, 0.51, 0.79, 0, 10.1],
    ],
    18,
  )
  for (let i = 0; i < 3; i++)
    line(
      head,
      leather,
      0.118,
      [-6.2, 8.7 + i, 7.44],
      [-3.4, 7.4 + i, 11.31],
      [0, 6.8 + i, 12.05],
      [3.4, 7.4 + i, 11.31],
      [6.2, 8.7 + i, 7.44],
    )
  if (ct) {
    loft(
      head,
      slate,
      [
        [17, 11.82, 13.2],
        [21.5, 12.24, 13.8],
        [25, 11, 12.9],
        [28.5, 8, 10],
        [30.3, 5, 6.75],
        [31, 2, 3],
      ],
      24,
      0.84,
    )
    loft(
      head,
      black,
      [
        [17.36, 12, 13.74],
        [18.54, 12.62, 14],
        [19.12, 12.56, 14.16],
      ],
      24,
      0.77,
    )
    box(head, rubber, 0, 22.86, 13.78, 7.52, 6.68, 1.46, 1.13).rotation.x =
      -0.24
    box(head, steel, 0, 23, 14.74, 4.3, 4, 1.5, 0.57)
    box(head, black, 0, 22.9, 15.46, 2.94, 1.56, 0.33)
    line(
      head,
      black,
      0.39,
      [-11.8, 11, 1],
      [-12.6, 8, 8],
      [-9.2, 6, 13],
      [-5, 6.4, 14],
    )
    box(head, rubber, -4.59, 6.4, 14, 4.9, 2.64, 2.78, 1.03)
  } else {
    line(
      head,
      leather,
      0.18,
      [0, 18, 10.24],
      [0, 23.5, 9.3],
      [0, 26.83, 6],
      [0, 27.92, 0],
      [0, 26, -6],
    )
    loft(head, rubber, [
      [16, 9.19, 10.64],
      [17, 9.3, 11.12],
      [19, 9.38, 11.03],
      [21, 9, 10.13],
    ])
  }
  for (const s of [-1, 1]) {
    if (ct) {
      box(
        head,
        black,
        s * 4.68,
        14.92,
        10.89,
        10.38,
        7.48,
        5,
        2.03,
      ).rotation.y = s * 0.29
      box(
        head,
        lens,
        s * 4.7,
        15.12,
        11.99,
        9.25,
        5.97,
        4.42,
        1.76,
      ).rotation.y = s * 0.29
      box(head, slate, 10.4 * s, 12, 0.1, 4.92, 11.68, 10, 2.26)
      box(head, rubber, 12.23 * s, 12, 0.2, 3, 9, 8, 1.39)
      box(head, black, s * 11.74, 21, 0, 2.18, 3.34, 14, 1.05)
      for (let j = 0; j < 5; j++)
        rod(head, steel, s * 12.89, 21, 5 - j * 2.35, 0.53, 0.42, 'x')
      box(head, ice, s * 8, 22, 11.02, 3.59, 1.28, 1.46, 0.34).rotation.y =
        s * 0.64
    } else {
      const eye = group(head, 'eye', s * 3.42, 14.8, 9.61)
      eye.rotation.y = s * 0.39
      eye.rotation.z = s * 0.08
      loft(eye, skin, [
        [-1.95, 1.95, 0.43],
        [-1.46, 3.29, 0.94],
        [0, 3.49, 1.03],
        [1.68, 3.35, 0.92],
        [1.94, 1.84, 0.66],
      ])
      loft(eye, ivory, [
        [-0.44, 0.78, 0.28, 0, 0.98],
        [0, 1.69, 0.36, 0, 1.04],
        [0.56, 1.01, 0.31, 0, 1],
      ])
      rod(eye, umber, 0, 0.03, 1.39, 0.56, 0.14)
      rod(eye, rubber, 0, 0.06, 1.49, 0.29, 0.12)
      rod(eye, ivory, -0.15, 0.22, 1.59, 0.094, 0.056)
      line(
        eye,
        umber,
        0.17,
        [-1.91, -0.01, 1.07],
        [-0.32, 0.61, 1.46],
        [1.62, 0.24, 1.13],
      )
      box(eye, leather, 0, 1.36, 1.15, 4.96, 0.68, 0.62, 0.27).rotation.z =
        s * 0.13
      line(
        eye,
        rubber,
        0.32,
        [-3, -0.48, 0.79],
        [-1.76, -1.78, 1.07],
        [1.96, -1.72, 0.92],
        [3.14, -0.4, 0.32],
      )
    }
    const side = s < 0 ? 'L' : 'R'
    box(hips, cloth, s * 17, 4, 4, 7, 12, 10, 1.5)
    box(spine, cloth, s * 12, 43, 7, 7, 11, 11, 2.2)
    const thigh = group(hips, side + 'Thigh', 9 * s)
    loft(thigh, trousers, [
      [-44, 5.8, 6],
      [-39, 6.52, 7],
      [-34, 7.36, 8],
      [-32, 6.9, 7.5],
      [-29, 7.7, 8.5],
      [-13, 8.5, 10],
      [-3, 8.81, 10.42],
      [3, 8, 9],
    ])
    box(thigh, trousers, s * 7, -22, 0, 5, 17, 13, 1.9)
    const shin = group(thigh, side + 'Shin', 0, -43)
    loft(shin, trousers, [
      [-35, 5, 5],
      [-29, 6, 6],
      [-24, 6.86, 6.81],
      [-14, 6, 7, 0, -1],
      [-9, 6.5, 7],
      [-5, 6, 6],
      [-1, 6.53, 7],
      [3, 6, 6],
    ])
    if (ct) {
      for (const h of [-8, 1])
        loft(shin, leather, [
          [h - 2, 7.01, 7.39],
          [h + 1, 7.06, 7.45],
        ])
      box(shin, rubber, 0, -2, 5.2, 11, 12.5, 4.3, 2.5)
      box(shin, slate, 0, -2, 7.25, 9.2, 9.8, 2.1, 1.7)
      for (const h of [-5, -2, 1]) box(shin, black, 0, h, 8.29, 6, 0.86, 0.54)
    }
    box(thigh, web, s * 9, -17, 0, 2.98, 5.5, 13.52, 1.12)
    loft(thigh, leather, [
      [-14, 8.84, 10.33],
      [-10, 9.14, 10.51],
    ])

    // Cargo seam and cuff follow the contour rather than floating off the shin.
    line(thigh,trimCloth,0.16,[s*8.6,-4,0],[s*8.25,-14,0.2],[s*7.7,-29,0.1],[s*6.2,-40,0]);
    line(shin,trimCloth,0.12,[s*6,-4,-1],[s*6.2,-12,-1],[s*6.4,-23,-0.5],[s*5.2,-34,-0.2]);
    const foot = group(shin, side + 'Boot', 0, -39)
    loft(
      foot,
      leather,
      [
        [-10, 5.55, 12.2, 0, 4.3],
        [-7, 5.6, 12.8, 0, 4.5],
        [-3, 5.55, 12.4, 0, 4.4],
        [0, 6, 8, 0, 1],
        [9, 6, 7],
        [12, 6, 6],
      ],
      12,
      0.65,
    )
    for(let h of [-8.8,-7.7]) loft(foot, rubber,[[h-0.65,5.75,12.95,0,4.5],[h,5.76,13,0,4.5]],20,0.64);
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
    box(arm, web, s * 7.28, -10, 0, 2.35, 10.14, 10.18, 1.44)
    box(arm, rubber, s * 8.46, -10, 0, 1.26, 6.56, 7.73, 0.54)
    for (let i = -1; i <= 1; i++)
      box(
        arm,
        mark,
        s * 9.13,
        -10,
        i * 1.83,
        0.29,
        3.92,
        1.13,
        0.14,
      ).rotation.x = 0.34
    for (let i = 0; i < 3; i++) {
      const fold = loft(arm, suit, [
        [-1.5, 6.13, 6.37],
        [0, 7.5, 7.84],
        [1, 7.18, 7.1],
      ])
      fold.position.y = -17 - i * 3.45
      fold.rotation.z = s * (i % 2 ? 0.13 : -0.13)
    }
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
    loft(fore, rubber, [
      [-27, 3.8, 3.7],
      [-26, 4.24, 4.02],
      [-22, 4.48, 4.71],
      [-21, 4.18, 4.3],
    ])
  }
  // Adult head/helmet outline: smaller than the bulky prototype, with
  // narrower helmet shell and mask. Preserve the named head joint/collider.
  for(const detail of head.children){
    detail.position.x*=0.89; detail.position.y=detail.position.y*0.92+1.1; detail.position.z*=0.9;
    detail.scale.multiply(new T.Vector3(0.89,0.92,0.90))
  }
}
