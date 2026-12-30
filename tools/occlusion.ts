import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MeshBVH } from 'three-mesh-bvh'

// Short-range visibility in bind pose, baked once into normalized RGB bytes.
// Bake each asset separately so changing weapon never leaves another gun's shadow.
export function bakeOcclusion(root: T.Object3D) {
  const directions = Array.from({ length: 32 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 32,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996323
    return new T.Vector3(r * Math.cos(a), y, r * Math.sin(a))
  })
  const meshes: T.Mesh[] = []
  root.traverse((o) => {
    if (o instanceof T.Mesh) meshes.push(o)
  })
  const geometry = mergeGeometries(
    meshes.map((m) => {
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld)
      for (const name in g.attributes)
        if (name !== 'position') g.deleteAttribute(name)
      return g.index ? g.toNonIndexed() : g
    }),
  )
  const bvh = new MeshBVH(geometry)
  const ray = new T.Ray(),
    n = new T.Vector3()
  const range = root.name === 'ct' || root.name === 't' ? 10 : 3.6
  for (const mesh of meshes) {
    const g = mesh.geometry,
      pos = g.getAttribute('position'),
      normals = g.getAttribute('normal')
    const rgb = new Uint8Array(3 * pos.count)
    // Merged, flat geometry has multiple copies of the same (point, normal)
    // at UV seams. They have identical occlusion even across texture islands.
    const cache = g.index ? null : new Map<string, number>()
    for (let i = 0; i < pos.count; i++) {
      const key = cache
        ? [
            pos.getX(i),
            pos.getY(i),
            pos.getZ(i),
            normals.getX(i),
            normals.getY(i),
            normals.getZ(i),
          ].join(',')
        : ''
      const previous = cache?.get(key)
      if (previous !== undefined) {
        rgb.fill(previous, i * 3, i * 3 + 3)
        continue
      }
      n.fromBufferAttribute(normals, i).transformDirection(mesh.matrixWorld)
      ray.origin
        .fromBufferAttribute(pos, i)
        .applyMatrix4(mesh.matrixWorld)
        .addScaledVector(n, 0.035)
      let shade = 0,
        sum = 0
      for (const d of directions) {
        const weight = d.dot(n)
        if (weight <= 0) continue
        sum += weight
        ray.direction.copy(d)
        const hit = bvh.raycastFirst(ray, T.DoubleSide, 0.01, range)
        if (hit) shade += weight * (1 - hit.distance / range)
      }
      const value = 255 * Math.pow(1 - (0.84 * shade) / (sum || 1), 1.6)
      cache?.set(key, value)
      rgb.fill(value, i * 3, i * 3 + 3)
    }
    g.setAttribute('color', new T.Uint8BufferAttribute(rgb, 3, true))
  }
}
