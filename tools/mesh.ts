import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import {
  mergeVertices,
  mergeGeometries,
} from 'three/addons/utils/BufferGeometryUtils.js'
export type Obj = T.Object3D
export type Mat = T.MeshStandardMaterial
export const pi = Math.PI
export function mat(
  name: string,
  color: number,
  metalness = 0,
  roughness = 0.76,
) {
  const m = new T.MeshStandardMaterial({ color, metalness, roughness })
  m.name = name
  return m
}
export const steel = mat('blued', 0x32383d, 0.84, 0.33),
  edge = mat('milled', 0x64666a, 0.85, 0.29),
  black = mat('oxide', 0x151820, 0.58, 0.47),
  rubber = mat('rubber', 0x17181a),
  wood = mat('walnut', 0x824022, 0.09, 0.43),
  leather = mat('leather', 0x302e29, 0.13, 0.54),
  cloth = mat('fabric', 0x484739),
  thread = mat('thread', 0x766c57),
  blue = mat('navy', 0x202c37),
  sand = mat('linen', 0x938776),
  skin = mat('skin', 0xb87c55),
  gold = mat('brass', 0xc58a31, 0.68, 0.34)
export function group(p: Obj, name: string, x = 0, y = 0, z = 0) {
  const g = new T.Bone()
  g.name = name
  g.position.set(x, y, z)
  p.add(g)
  return g
}
export function mesh(p: Obj, g: T.BufferGeometry, m: Mat, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(g, m)
  p.add(o)
  o.position.set(x, y, z)
  return o
}
export function box(
  p: Obj,
  m: Mat,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  l: number,
  r = 0.09,
) {
  return mesh(p, new RoundedBoxGeometry(w, h, l, 1, r), m, x, y, z)
}
export function rod(
  p: Obj,
  m: Mat,
  x: number,
  y: number,
  z: number,
  r: number,
  l: number,
  axis = 'z',
  n = 16,
) {
  const o = mesh(p, new T.CylinderGeometry(r, r, l, n), m, x, y, z)
  if (axis === 'z') o.rotation.x = pi / 2
  if (axis === 'x') o.rotation.z = pi / 2
  return o
}
export function line(p: Obj, m: Mat, r: number, ...pts: number[][]) {
  return mesh(
    p,
    new T.TubeGeometry(
      new T.CatmullRomCurve3(pts.map((a) => new T.Vector3(...a))),
      pts.length * 3,
      r,
      6,
      false,
    ),
    m,
  )
}
// Elliptical sections [height, half width, half depth, lateral offset, depth offset].
export function loft(p: Obj, m: Mat, rows: number[][], n = 16, power = 1) {
  const v: number[] = [],
    uv: number[] = [],
    idx: number[] = []
  const shape = (a: number) => Math.sign(a) * Math.pow(Math.abs(a), power)
  const last = rows.length - 1
  const list = [
    [rows[0][0], 0.001, 0.001, ...rows[0].slice(3)],
    ...rows,
    [rows[last][0], 0.001, 0.001, ...rows[last].slice(3)],
  ]
  list.forEach(([y, w, d, x = 0, z = 0], j) => {
    for (let i = 0; i < n; i++) {
      const a = (i * pi * 2) / n
      v.push(x + w * shape(Math.cos(a)), y, z + d * shape(Math.sin(a)))
      uv.push(i / n, j / (list.length - 1))
      const k = j * n + i,
        b = j * n + ((i + 1) % n)
      if (j) idx.push(k - n, k, b, b, b - n, k - n)
    }
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return mesh(p, g, m)
}
export function along(
  p: Obj,
  m: Mat,
  y: number,
  rows: number[][],
  power = 0.68,
) {
  const o = loft(p, m, rows, 20, power)
  o.rotation.x = pi / 2
  o.position.y = y
  return o
}
export function batch(p: Obj) {
  const map = new Map<Mat, T.BufferGeometry[]>()
  for (const o of [...p.children]) {
    if (!(o instanceof T.Mesh) || o instanceof T.SkinnedMesh) {
      batch(o)
      continue
    }
    o.updateMatrix()
    const g = (
      o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
    ).applyMatrix4(o.matrix)
    if (!map.has(o.material)) map.set(o.material, [])
    map.get(o.material)!.push(g)
    p.remove(o)
  }
  for (const [m, gs] of map) mesh(p, mergeVertices(mergeGeometries(gs)), m)
}
