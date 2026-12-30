import {prepareWeaponArt} from '../src/weapon-finishes'
/** Offline-only studio rendering for the inventory's baked, original artwork. */
import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { makeHeldProp, makeArenaProp, type ArenaPropKind } from '../src/view-skins'
import { WEAPONS } from '../src/weapon-catalog'
import { UTILITY_DEFS } from '../src/utility-catalog'

const width = 256, height = 128, ssaa = 4
const renderer = new T.WebGLRenderer({
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: true,
})
renderer.setSize(width * ssaa, height * ssaa, false)
renderer.setClearColor(0, 0)
renderer.outputColorSpace = T.SRGBColorSpace
renderer.toneMapping = T.NeutralToneMapping
renderer.toneMappingExposure = 1.10
const gl = renderer.getContext()
const scene = new T.Scene()
const pmrem = new T.PMREMGenerator(renderer)
const room = new RoomEnvironment()
const reflection = pmrem.fromScene(room).texture
scene.environment = reflection
scene.environmentIntensity = 0.96
room.dispose()
pmrem.dispose()
scene.add(new T.HemisphereLight(0xebf2ff, 0x929085, 0.84))
for (const [color, intensity, at] of [
  [0xfff2e3, 2.3, [5, 6, 3]],
  [0xd4e7ff, 0.86, [2, 1, -6]],
  [0xffffff, 1.43, [-4, 5, -2]],
] as const) {
  const light = new T.DirectionalLight(color, intensity)
  light.position.set(at[0], at[1], at[2])
  scene.add(light)
}
const camera = new T.OrthographicCamera(-1, 1, 0.5, -0.5, 0.001, 1000)
const downsample = document.createElement('canvas')
downsample.width = width
downsample.height = height
const ctx = downsample.getContext('2d', { alpha: true })!
ctx.imageSmoothingEnabled = true
ctx.imageSmoothingQuality = 'high'

const utilityIds = new Set<string>([...UTILITY_DEFS.map(x => x.id), 'objective'])
const heldIds = new Set(WEAPONS.map(x => x.id))

// Capture exact geometry, not an approximated silhouette. The display twins
// are offset only in the studio scene, so both existing props remain visible.
function render(id: string) {
  const utility = utilityIds.has(id)
  if (!utility && !heldIds.has(id)) throw new Error('Unknown preview: ' + id)
  const body = utility ? makeArenaProp(id as ArenaPropKind) : makeHeldProp(id)?.body
  if (!body) throw new Error('No original art for ' + id)
  if (id === 'dualies') {
    const twin = body.getObjectByName('twin')
    if (!twin) throw new Error('Twin art missing')
    body.remove(twin)
    const size = new T.Box3().setFromObject(body, true).getSize(new T.Vector3())
    body.add(twin)
    twin.position.set(-size.x * 0.6, -size.y * 0.96, size.z * 0.38)
  }
  scene.add(body)
  body.updateMatrixWorld(true)
  const bounds = new T.Box3().setFromObject(body, true)
  if (bounds.isEmpty()) throw new Error('Empty original art: ' + id)
  const center = bounds.getCenter(new T.Vector3())
  const span = bounds.getSize(new T.Vector3()).length()
  const dir = utility ? new T.Vector3(1, 0.50, 0.64) : new T.Vector3(1, 0.34, 0.20)
  camera.position.copy(center).addScaledVector(dir.normalize(), Math.max(1, span) * 2.5)
  camera.up.set(0, 1, 0)
  camera.lookAt(center)
  camera.updateMatrixWorld(true)
  const point = new T.Vector3(), box = new T.Box2()
  let vertices = 0
  body.traverseVisible(node => {
    if (!(node instanceof T.Mesh)) return
    const pos = node.geometry.getAttribute('position')
    if (!pos) return
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
      box.expandByPoint(new T.Vector2(point.x, point.y))
      vertices++
    }
  })
  if (!vertices || box.isEmpty()) throw new Error('No visible vertices: ' + id)
  const size = box.getSize(new T.Vector2()), mid = box.getCenter(new T.Vector2())
  const viewWidth = Math.max(size.x / 0.92, size.y / 0.83 * width / height)
  const viewHeight = viewWidth * height / width
  camera.left = mid.x - viewWidth / 2
  camera.right = mid.x + viewWidth / 2
  camera.top = mid.y + viewHeight / 2
  camera.bottom = mid.y - viewHeight / 2
  camera.far = Math.max(10, span * 6)
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(renderer.domElement, 0, 0, width, height)
  const pixels = ctx.getImageData(0, 0, width, height).data
  let filled = 0, transparent = 0
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] > 64) filled++
    if (!pixels[i]) transparent++
  }
  if (filled < width * height * 0.02 || !transparent) throw new Error('Invalid alpha render ' + id)
  const error = gl.getError()
  if (error !== gl.NO_ERROR) throw new Error('WebGL ' + error + ' for ' + id)
  scene.remove(body)
  const geometries = new Set<T.BufferGeometry>()
  body.traverse(o => { if (o instanceof T.Mesh) geometries.add(o.geometry) })
  geometries.forEach(g => g.dispose())
  return { data: downsample.toDataURL('image/webp', 0.94), vertices, filled, transparent }
}

await prepareWeaponArt()
Object.assign(window, { armoryPreview: {
  held: [...heldIds], utilities: [...utilityIds], render,
} })
