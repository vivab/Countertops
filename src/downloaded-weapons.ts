import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { DUAL_LANE, applyDownloadedPropFinish } from './view-skins'
import { weaponById } from './weapon-catalog'
import { WeaponArtQueue } from './weapon-art-queue'

type Point = [number, number, number]
export type DownloadedProp = {
  body: T.Group
  muzzle: Point
  support?: Point
  muzzleUncovered?: Point
  magContact?: Point
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const imageLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
// Mobile WebKit can reject an embedded image in ImageBitmapLoader despite
// normal HTML image decoding working. Keep a second same-origin decode path.
imageLoader.register(parser => {
  parser.textureLoader = new T.TextureLoader(parser.options.manager)
    .setCrossOrigin(parser.options.crossOrigin)
  return { name: 'CountertopsImageCompatibility' }
})
const point = (v: unknown): v is Point =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((x) => typeof x === 'number' && Number.isFinite(x))

async function localGLB(path: string, attempt: number) {
  // Version the local URLs independently from the JS bundle: a long-lived
  // phone tab's cache may otherwise serve a previous failed response.
  const artRevision = ['third-party/weapons/m4.glb', 'third-party/weapons/p250.glb'].includes(path) ? '082' : '072'
  const url = import.meta.env.BASE_URL + path + '?art=' + artRevision
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.min(60_000, 20_000 + 10_000 * attempt))
  try {
    const r = await fetch(url, {
      cache: attempt === 1 ? 'default' : 'reload',
      signal: controller.signal,
      credentials: 'same-origin',
    })
    if (!r.ok) throw new Error('Weapon model HTTP ' + r.status)
    const bytes = await r.arrayBuffer()
    // A cached HTML/error document must not be handed to the 3D decoder.
    if (bytes.byteLength < 20 || new DataView(bytes).getUint32(0, true) !== 0x46546c67) {
      throw new Error('Invalid local GLB response')
    }
    return bytes
  } finally { clearTimeout(timer) }
}

// The imported arcade pistol artwork includes oversized decorative shells.
// Select complete disconnected art islands, not triangle slices, to omit
// redundant screen-space ornament while keeping every visible surface intact.
// These bounds are in the normalized art rig, not equipment dimensions.
function omitArtIslands(
  body: T.Group,
  node: T.Mesh,
  hide: (bounds: T.Box3) => boolean,
) {
  const geo = node.geometry
  const p = geo.getAttribute('position')
  if (!p || p.count === 0) return
  const index = geo.getIndex()
  const at = (i: number) => index ? index.getX(i) : i
  const vertexCount = index?.count ?? p.count
  const roots = new Int32Array(p.count)
  for (let i = 0; i < roots.length; i++) roots[i] = i
  const find = (n: number) => {
    while (roots[n] !== n) {
      roots[n] = roots[roots[n]]
      n = roots[n]
    }
    return n
  }
  const join = (a: number, b: number) => { roots[find(a)] = find(b) }
  const transform = new T.Matrix4().copy(body.matrixWorld).invert().multiply(node.matrixWorld)
  const points = new Array<T.Vector3>(p.count)
  const weld = new Map<string, number>()
  // Quantized weld restores adjacency across UV/normal splits.
  for (let i = 0; i < p.count; i++) {
    const v = new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(transform)
    points[i] = v
    const key = v.toArray().map(x => Math.round(x * 1e4)).join(',')
    const earlier = weld.get(key)
    if (earlier === undefined) weld.set(key, i)
    else join(i, earlier)
  }
  for (let i = 0; i < vertexCount; i += 3) {
    join(at(i), at(i+1))
    join(at(i), at(i+2))
  }
  const islandBounds = new Map<number, T.Box3>()
  for (let i = 0; i < p.count; i++) {
    const id = find(i)
    let box = islandBounds.get(id)
    if (!box) { box = new T.Box3(); islandBounds.set(id, box) }
    box.expandByPoint(points[i])
  }
  const suppressed = new Set<number>()
  for (const [id, bounds] of islandBounds) if (hide(bounds)) suppressed.add(id)
  if (!suppressed.size) return
  const kept: number[] = []
  for (let i = 0; i < vertexCount; i += 3)
    if (!suppressed.has(find(at(i))))
      kept.push(at(i), at(i+1), at(i+2))
  if (!kept.length) node.visible = false
  else geo.setIndex(kept)
}

function cleanPistolArt(body: T.Group, id: string) {
  if (id !== 'usp' && id !== 'deagle') return
  body.updateMatrixWorld(true)
  const upperDecoration = (b: T.Box3) =>
    b.min.y > 2.03 && b.min.z > 1.8 && b.max.z < 5.95
  const lowerDecoration = (b: T.Box3) => b.max.y < -3
  const visualAttachment = body.getObjectByName('sil')
  if (id === 'usp') {
    // Omit the floating, blocky rear ornament and the redundant lower
    // decoration seen in the prior gameplay capture. The remaining
    // exterior art and the prop's authored animation origin stay intact.
    body.getObjectByName('usp')?.traverse(node => {
      if (node instanceof T.Mesh) omitArtIslands(body, node, b =>
        upperDecoration(b) || (b.max.y < -4.5 && b.max.z < -6.5),
      )
    })
    visualAttachment?.traverse(node => {
      if (node instanceof T.Mesh) omitArtIslands(body, node, lowerDecoration)
    })
  }
  body.traverse(node => {
    if (!(node instanceof T.Mesh) || Array.isArray(node.material) ||
      !(node.material instanceof T.MeshStandardMaterial)) return
    const m = node.material
    // The existing finish was nearly silver-white under the view lighting.
    // Keep source texture grain while replacing its toy-like high contrast.
    if (m.name === 'downloaded-finish-1') {
      m.color.setScalar(id === 'usp' ? 0.30 : 0.46)
      m.metalness = 0.30
      m.roughness = 0.70
      m.envMapIntensity = 0.36
    } else if (m.name === 'downloaded-finish-0') {
      m.color.setScalar(id === 'usp' ? 0.60 : 0.72)
      m.roughness = Math.max(0.79, m.roughness)
    }
  })
}

async function fetchProp(id: string, attempt: number) {
  // Art ships with the build. No third-party CDN/network contact in a match.
  const path = 'third-party/weapons/' + id + '.glb'
  const bytes = await localGLB(path, attempt)
  const safariMobile = typeof navigator !== 'undefined' &&
    /iPhone|iPad|iPod/i.test(navigator.userAgent)
  const preferred = safariMobile || attempt > 1 ? imageLoader : loader
  let scene: T.Group
  try {
    ;({ scene } = await preferred.parseAsync(bytes, import.meta.env.BASE_URL))
  } catch (error) {
    const alternate = preferred === imageLoader ? loader : imageLoader
    ;({ scene } = await alternate.parseAsync(bytes, import.meta.env.BASE_URL))
  }
  const source = scene.getObjectByName(id)
  if (!source || !point(source.userData.visualTip))
    throw new Error('Invalid visual art: ' + id)
  let meshCount = 0, texturedCount = 0
  source.traverse(node => {
    if (node instanceof T.Mesh && node.geometry.getAttribute('position')?.count > 0) {
      meshCount++
      const mats = Array.isArray(node.material) ? node.material : [node.material]
      if (mats.some(m => m instanceof T.MeshStandardMaterial && m.map?.image)) texturedCount++
    }
  })
  if (!meshCount) throw new Error('Empty visual art: ' + id)
  if (source.userData.texturedExternal && !texturedCount)
    throw new Error('No decoded source textures: ' + id)
  const body = new T.Group()
  body.name = id
  body.add(source)
  // Promote the cosmetic detachable prop to the view animation's coordinate
  // space while preserving its original art transform. Never alter gameplay.
  scene.updateMatrixWorld(true)
  body.updateMatrixWorld(true)
  for (const name of ['mag', 'sil']) {
    const child = source.getObjectByName(name)
    if (child) body.attach(child)
  }
  if (!source.userData.texturedExternal)
    body.traverse((node) =>
      applyDownloadedPropFinish(node, id.startsWith('knife')),
    )
  else
    body.traverse((node) => {
      if (!(node instanceof T.Mesh) || Array.isArray(node.material)) return
      const m = node.material
      if (!(m instanceof T.MeshStandardMaterial)) return
      // Original maps remain untouched. Clamp unusual source optical
      // material values to the neutral QASR lighting response.
      if (m instanceof T.MeshPhysicalMaterial && m.ior > 2) {
        m.ior = 1.55
        m.specularIntensity = 0.58
      }
      if (/glass|lens/i.test(node.name + ' ' + m.name)) {
        m.color.set(0x29434b)
        m.roughness = 0.36
        m.metalness = 0.12
        m.envMapIntensity = 0.45
        m.emissive.set(0x000000)
        m.emissiveIntensity = 0
        if (m instanceof T.MeshPhysicalMaterial) {
          m.ior = 1.42
          m.specularIntensity = 0.4
        }
      }
      m.needsUpdate = true
    })
  cleanPistolArt(body, id)
  body.userData.downloadedArt = true
  body.userData.texturedExternal = Boolean(source.userData.texturedExternal)
  const mag = body.getObjectByName('mag')
  // Contact on the decorative prop actually rendered by the reload clip.
  // Cache it once in the animation part's local visual coordinates.
  let magContact: Point | undefined
  if (mag) {
    body.updateMatrixWorld(true)
    const b = new T.Box3().setFromObject(mag)
    if (!b.isEmpty()) {
      const center = b.getCenter(new T.Vector3())
      magContact = mag.worldToLocal(center).toArray()
    }
  }
  const muzzle = source.userData.visualTip as Point
  const support = point(source.userData.visualSupport)
    ? source.userData.visualSupport
    : undefined
  let muzzleUncovered: Point | undefined
  if (id === 'usp' && body.getObjectByName('sil')) {
    // The animation's shorter virtual flash point, not physical geometry.
    muzzleUncovered = [muzzle[0], muzzle[1], Math.min(-14, muzzle[2] * 0.56)]
  }
  if (id === 'dualies') {
    const twin = body.clone(true)
    twin.name = 'twin'
    twin.position.set(DUAL_LANE, -0.8, 1)
    body.add(twin)
  }
  return { body, muzzle, support, muzzleUncovered, magContact }
}

const requests = new WeaponArtQueue<DownloadedProp>(
  fetchProp,
  (id, error) => console.warn('Weapon art temporarily unavailable; retaining local fallback', id, error),
  Date.now, 2,
  prop => {
    const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>(), textures = new Set<T.Texture>()
    prop.body.traverse(node => {
      if (!(node instanceof T.Mesh)) return
      geometries.add(node.geometry)
      for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
        materials.add(m)
        // Generic props share their cosmetic tiles with the fallback rack.
        // Only embedded artist textures belong to this particular prop.
        if (prop.body.userData.texturedExternal)
          for (const value of Object.values(m)) if (value instanceof T.Texture) textures.add(value)
      }
    })
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) material.dispose()
    for (const texture of textures) texture.dispose()
  },
)
if (typeof window !== 'undefined') window.addEventListener('online', () => requests.reconnect())

/** Lazy, cached visual swap. Temporary errors leave the visible authored fallback. */
export function downloadedProp(id: string): DownloadedProp | undefined {
  return weaponById(id) ? requests.get(id) : undefined
}
export function warmEquippedWeaponArt(ids: readonly string[], active: string) {
  if (weaponById(active)) requests.warm(ids.filter(id => !!weaponById(id)), active)
}
export function downloadedArtState(
  id: string,
): 'downloaded' | 'loading' | 'fallback' {
  return requests.status(id)
}

// Separate pinned, small third-person geometry. Never clone the player's
// retired high-detail cache into NPCs (that would keep every asset resident).
const npcVisuals = new WeaponArtQueue<T.Group>(
  async (id, attempt) => {
    const bytes = await localGLB('third-party/weapons/npc/'+id+'.glb', attempt)
    const {scene} = await loader.parseAsync(bytes, import.meta.env.BASE_URL)
    const root = scene.getObjectByName(id)
    if (!root) throw new Error('NPC art not found: '+id)
    let meshes=0
    root.traverse(node => { if (node instanceof T.Mesh) meshes++ })
    if (!meshes) throw new Error('Empty NPC art: '+id)
    const body = new T.Group()
    body.name = id
    body.userData.visualSupport = root.userData.visualSupport
    body.add(root)
    return body
  },
  () => {}, Date.now, 1,
)
export function npcWeaponArt(id: 'ak47' | 'usp'): T.Group | undefined {
  return typeof window === 'undefined' ? undefined : npcVisuals.get(id)
}
