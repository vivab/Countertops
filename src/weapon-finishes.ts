import * as T from 'three'

// Shared by the studio renderer and the live first-person models. All values
// are linear multipliers, applied to the vertex tint and real surface scans.
function finish(
  name: string,
  metalness: number,
  roughness: number,
  relief: number,
) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness,
    roughness,
    normalScale: new T.Vector2(relief, relief),
    envMapIntensity: 1.04,
  })
  m.name = name
  return m
}
export const finishes = [
  finish('polymer', 0.04, 1, 0.52),
  finish('steel', 0.81, 0.83, 0.29),
  finish('glass', 0.32, 0.14, 0),
  finish('walnut', 0.02, 0.72, 0.53),
]
// Tinted moulded parts have a narrow matte response. Keep the scanned
// microstructure without turning highlights into large glossy blotches.
const polymer = finishes[0]
polymer.color.setRGB(0.86, 0.99, 1.03)
polymer.onBeforeCompile = (shader) => {
  const section = '#include <roughnessmap_fragment>'
  shader.fragmentShader = shader.fragmentShader.replace(
    section,
    section + '\nroughnessFactor = 0.51 + 0.32 * roughnessFactor;',
  )
}

let lighting: Record<string, string> = {}
let ready: Promise<void> | undefined
export function prepareWeaponArt() {
  return (ready ??= load())
}

async function load() {
  const root = import.meta.env.BASE_URL
  const loader = new T.TextureLoader()
  const loadMap = async (name: string, type: string) => {
    const t = await loader.loadAsync(
      root + 'third-party/finishes/' + name + '-' + type + '.webp',
    )
    if (type === 'color') t.colorSpace = T.SRGBColorSpace
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 4
    return t
  }
  await Promise.all([
    fetch(root + 'gear-ao.json?v=0120')
      .then(async (response) => {
        if (response.ok) lighting = await response.json()
      })
      .catch(() => {
        /* The vertex tint also works without the light bake. */
      }),
    ...finishes
      .filter((m) => m.name !== 'glass')
      .map(async (m) => {
        const maps = await Promise.all(
          ['color', 'normal', 'rough'].map((type) => loadMap(m.name, type)),
        )
        ;[m.map, m.normalMap, m.roughnessMap] = maps
        m.needsUpdate = true
      }),
  ])
}

// The bake uses a single byte per vertex in traversal order, including
// moving subassemblies in their rest pose. Both halves of a pair share buffers.
export function shadeWeapon(id: string, body: T.Group) {
  if (!lighting[id]) return
  const bytes = atob(lighting[id])
  const visited = new Set<T.BufferGeometry>()
  body.traverse((o) => {
    if (o instanceof T.Mesh) visited.add(o.geometry)
  })
  let offset = 0
  for (const g of visited) offset += g.attributes.color.count
  if (offset !== bytes.length) return
  offset = 0
  for (const g of visited) {
    const c = g.attributes.color
    for (let i = 0; i < c.count; i++) {
      const factor = 0.13 + (0.87 * bytes.charCodeAt(offset++)) / 255
      c.setXYZ(i, c.getX(i) * factor, c.getY(i) * factor, c.getZ(i) * factor)
    }
  }
}
