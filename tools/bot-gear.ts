import * as T from 'three'
import { MeshoptSimplifier as simplify } from 'meshoptimizer'
import { botChoices } from '../src/bot-shop'
import { makeHeldProp } from '../src/view-skins'

// Preserve each authored silhouette, paint, palm anchors and two moving
// assemblies. Weld the UV seams and reduce each rigid part offline. Every
// instance shares its indexed geometry with all bots using this loadout.
export async function bakeBotGear(scene: T.Scene) {
  await simplify.ready
  const material = new T.MeshStandardMaterial({
    name: 'squad',
    metalness: 0.42,
    roughness: 0.56,
    vertexColors: true,
  })
  for (const id of new Set(botChoices.flat())) {
    const { body, primary, support, muzzle, magContact } = makeHeldProp(id)!
    body.updateMatrixWorld(true)
    const root = new T.Group()
    root.name = 'npc_' + id
    root.userData = { primary, support, muzzle, magContact }
    const parts = ['receiver', 'mag', 'bolt']
    const bins = parts.map(() => ({
      positions: [] as number[],
      colors: [] as number[],
    }))
    body.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      let part = 0
      for (let p = o.parent; p && p !== body; p = p.parent)
        if (parts.includes(p.name)) part = parts.indexOf(p.name)
      const bin = bins[part]
      const pos = o.geometry.attributes.position,
        col = o.geometry.attributes.color
      const v = new T.Vector3()
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)
        bin.positions.push(v.x, v.y, v.z)
        bin.colors.push(col.getX(i), col.getY(i), col.getZ(i))
      }
      o.geometry.dispose()
    })
    for (const [k, bin] of bins.entries()) {
      const node = new T.Group()
      node.userData.name = parts[k]
      root.add(node)
      const pivot = body.getObjectByName(parts[k])
      if (pivot) node.position.setFromMatrixPosition(pivot.matrixWorld)
      if (!bin.positions.length) continue
      const points = new Float32Array(bin.positions)
      const index = simplify.generatePositionRemap(points, 3)
      const [tri] = simplify.simplify(
        index,
        points,
        3,
        3 * Math.max(32, Math.floor(index.length / 24)),
        0.028,
        ['Prune'],
      )
      const [remap, n] = simplify.compactMesh(tri)
      const pos = new Float32Array(n * 3),
        color = new Uint8Array(n * 3)
      for (let i = 0; i < remap.length; i++) {
        const to = remap[i]
        if (to >= n) continue
        for (let j = 0; j < 3; j++) {
          pos[3 * to + j] = points[3 * i + j] - node.position.getComponent(j)
          color[3 * to + j] = Math.min(
            255,
            Math.round(255 * bin.colors[3 * i + j]),
          )
        }
      }
      const g = new T.BufferGeometry()
      g.setIndex(new T.Uint16BufferAttribute(tri, 1))
      g.setAttribute('position', new T.BufferAttribute(pos, 3))
      g.setAttribute('color', new T.BufferAttribute(color, 3, true))
      g.computeVertexNormals()
      node.add(new T.Mesh(g, material))
    }
    scene.add(root)
  }
}
