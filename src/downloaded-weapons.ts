import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { DUAL_LANE, applyDownloadedPropFinish } from './view-skins'
import { weaponById } from './weapon-catalog'

type Point = [number, number, number]
export type DownloadedProp = {
  body: T.Group
  muzzle: Point
  support?: Point
  muzzleUncovered?: Point
  magContact?: Point
}
type RequestState =
  { state: 'loading' | 'failed' } | { state: 'ready'; prop: DownloadedProp }
const requests = new Map<string, RequestState>()
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const point = (v: unknown): v is Point =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((x) => typeof x === 'number' && Number.isFinite(x))

async function fetchProp(id: string) {
  // Art ships with the build. No third-party CDN/network contact in a match.
  const path = import.meta.env.BASE_URL + 'third-party/weapons/' + id + '.glb'
  const { scene } = await loader.loadAsync(path)
  const source = scene.getObjectByName(id)
  if (!source || !point(source.userData.visualTip))
    throw new Error('Invalid visual art: ' + id)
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
  body.userData.downloadedArt = true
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

/** Lazy, cached visual swap. Missing GLB uses the authored emergency fallback. */
export function downloadedProp(id: string): DownloadedProp | undefined {
  const request = requests.get(id)
  if (request?.state === 'ready') return request.prop
  if (!request && weaponById(id)) {
    requests.set(id, { state: 'loading' })
    void fetchProp(id)
      .then((prop) => requests.set(id, { state: 'ready', prop }))
      .catch((error) => {
        requests.set(id, { state: 'failed' })
        console.warn(
          'Weapon art unavailable; retaining local fallback',
          id,
          error,
        )
      })
  }
  return undefined
}
export function downloadedArtState(
  id: string,
): 'downloaded' | 'loading' | 'fallback' {
  const state = requests.get(id)?.state
  return state === 'ready'
    ? 'downloaded'
    : state === 'loading'
      ? 'loading'
      : 'fallback'
}
