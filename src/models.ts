import { Wrist, wristMounts } from './wrist'
import { palmFits } from './grip-contacts'
import { HandPose } from './hand-pose'
import { readyPose, viewElbow } from './view-framing'
import { pairedPart, posePair, punch, slideTravel } from './paired-motion'
import { prepareWeaponArt } from './weapon-finishes'
import { pose } from './motion'
import { boltKnob } from './marksman'
import {
  makeArenaProp,
  makeHeldProp,
  type ArenaPropKind,
  type Point,
} from './view-skins'
import { grips, viewElbows, originalGripFits } from './grips'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { Arsenal, Player, clamp } from './simulation'
export const V = T.Vector3
export function texture(
  draw: (c: CanvasRenderingContext2D) => void,
  size = 512,
) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  draw(canvas.getContext('2d')!)
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  return t
}
// Build mottled surfaces from several noise scales without per-frame shaders.
export function weather(c: CanvasRenderingContext2D, strength: number) {
  const tile = document.createElement('canvas')
  const tc = tile.getContext('2d')!
  c.save()
  for (const size of [8, 16, 32, 64, 128]) {
    tile.width = tile.height = size + 1
    const a = tc.createImageData(size + 1, size + 1)
    for (let i = 0; i < a.data.length; i += 4) {
      const value = Math.random() * 255
      a.data.set([value, value, value, 255], i)
    }
    // Repeat the first row and column beyond the last texel for linear filtering.
    const pitch = (size + 1) * 4
    for (let y = 0; y < size; y++)
      a.data.copyWithin(y * pitch + size * 4, y * pitch, y * pitch + 4)
    a.data.copyWithin(pitch * size, 0, pitch)
    tc.putImageData(a, 0, 0)
    c.globalAlpha = strength * (8 / size) ** 0.43
    c.globalCompositeOperation = 'overlay'
    const dx = c.canvas.width / size,
      dy = c.canvas.height / size
    c.drawImage(
      tile,
      -dx * 0.5,
      -dy * 0.5,
      c.canvas.width + dx,
      c.canvas.height + dy,
    )
  }
  c.restore()
}
export function grain(style: string) {
  return texture((c) => {
    const a = c.createImageData(512, 512)
    for (let y = 0; y < 512; y++)
      for (let x = 0; x < 512; x++) {
        const i = 4 * (x + y * 512),
          n = Math.random()
        const u =
          x + 6 * Math.sin(y * 0.025 + x * 0.05) + 3 * Math.sin(y * 0.049)
        const l =
          style === 'wood'
            ? 189 +
              Math.sin(u * 0.32) * 19 +
              Math.sin(u * 0.93) * 13 +
              25 * Math.sin(u * 0.11) +
              36 * n
            : style === 'cloth'
              ? 159 +
                27 * Math.sin((x + y) * 1.57) +
                44 * n +
                17 * Math.cos((x - y) * 2.1)
              : 186 + 69 * n
        a.data.set([l, l, l, 255], i)
      }
    c.putImageData(a, 0, 0)
    if (style === 'wood' || style === 'cloth') {
      weather(c, 0.25)
    }
    if (style === 'metal')
      for (let i = 0; i < 300; i++) {
        let x = Math.random() * 512,
          y = Math.random() * 512
        c.strokeStyle = i % 4 === 0 ? '#281d164a' : '#ffffffae'
        c.lineWidth = 0.85
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x + Math.random() * 8, y + Math.random() * 40)
        c.stroke()
      }
  })
}
// Dedicated cosmetic finish maps for the held game models. Keep the map's
// own timber/concrete textures unchanged and avoid flashy painted accents.
// A deterministic tile pattern stays consistent between game sessions.
function finish(style: 'wood' | 'dark' | 'satin' | 'matte') {
  return texture((c) => {
    const a = c.createImageData(256, 256)
    let seed = 19377
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        const n = seed / 4294967296 - 0.5
        const u = (x / 256) * Math.PI * 2
        const v = (y / 256) * Math.PI * 2
        const broad = Math.sin(u * 3 + Math.sin(v * 2)) * Math.cos(v * 3)
        const grain = 14 * u + Math.sin(v * 2) * 1.7 + Math.sin(v * 3) * 0.5
        const l =
          style === 'wood'
            ? 216 +
              12 * Math.sin(grain) +
              7 * Math.sin(grain * 3) +
              broad * 8 +
              n * 9
            : style === 'satin'
              ? 234 + 5 * Math.sin(u * 49 + Math.sin(v * 2)) + broad * 4 + n * 8
              : style === 'dark'
                ? 228 + broad * 9 + n * 12
                : 223 + broad * 5 + n * 14
        const i = (y * 256 + x) * 4
        a.data.set([l, l, l, 255], i)
      }
    }
    c.putImageData(a, 0, 0)
  }, 256)
}
// Materials on the held props have their own finish tiles. Actor uniforms
// retain their previous UVs, colors and shader parameters. The tiny tiles are
// shared for all three legacy props and for both first- and third-person clones.
type PropFinish = 'steel' | 'polymer' | 'brushed' | 'wood'
function propAlbedo(style: PropFinish) {
  return texture((c) => {
    const n = 192,
      pixels = c.createImageData(n, n)
    let seed = 26791 + style.length * 313
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        const rnd = seed / 4294967296
        const u = (x / n) * Math.PI * 2,
          v = (y / n) * Math.PI * 2
        const bloom = Math.sin(2 * u + Math.sin(3 * v)) * Math.cos(v * 3)
        const mottled = Math.sin(5 * u + Math.cos(2 * v)) * Math.sin(7 * v + u)
        const veins = 18 * u + Math.sin(v * 2) * 2.1 + Math.cos(v * 3) * 0.45
        let level =
          style === 'wood'
            ? 223 +
              13 * Math.sin(veins) +
              7 * Math.cos(veins * 2) +
              8 * bloom +
              10 * (rnd - 0.5)
            : style === 'steel'
              ? 219 + 9 * bloom + 5 * mottled + 12 * (rnd - 0.5)
              : style === 'brushed'
                ? 227 +
                  6 * Math.sin(44 * u + Math.sin(v * 2)) +
                  6 * bloom +
                  10 * (rnd - 0.5)
                : 216 + 8 * bloom + 6 * mottled + 22 * (rnd - 0.5)
        const scratch = Math.sin(v * 39 + Math.sin(u * 11) * 0.45)
        if (style !== 'wood' && rnd > 0.94 && scratch > 0.88)
          level += style === 'polymer' ? 9 : 18
        const at = (y * n + x) * 4
        pixels.data.set([level, level, level, 255], at)
      }
    c.putImageData(pixels, 0, 0)
  }, 192)
}
// Fine normal and roughness variation without changing geometry, hitboxes,
// animations or scene lighting. Only the held model materials use these tiles.
function propMicro() {
  const size = 128,
    normal = new Uint8Array(size * size * 4),
    rough = new Uint8Array(size * size * 4),
    height = new Float32Array(size * size)
  let seed = 90389
  for (let i = 0; i < height.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const x = i % size,
      y = Math.floor(i / size)
    height[i] =
      0.22 *
        Math.sin((x * 6 * Math.PI) / size) *
        Math.cos((y * 10 * Math.PI) / size) +
      0.28 * Math.sin((x * 38 * Math.PI) / size) +
      (seed / 4294967296 - 0.5) * 0.24
  }
  const h = (x: number, y: number) =>
    height[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x,
        dx = (h(x - 1, y) - h(x + 1, y)) * 0.24,
        dy = (h(x, y - 1) - h(x, y + 1)) * 0.24
      const k = 1 / Math.hypot(dx, dy, 1)
      normal.set(
        [128 + 127 * dx * k, 128 + 127 * dy * k, 128 + 127 * k, 255],
        i * 4,
      )
      const r = Math.round(225 + height[i] * 33)
      rough.set([r, r, r, 255], i * 4)
    }
  const make = (bytes: Uint8Array) => {
    const t = new T.DataTexture(bytes, size, size)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.magFilter = T.LinearFilter
    t.minFilter = T.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.needsUpdate = true
    return t
  }
  return { normal: make(normal), rough: make(rough) }
}
export async function kit() {
  const [{ scene: root }] = await Promise.all([
    new GLTFLoader().loadAsync(
      import.meta.env.BASE_URL + 'kit.glb?v=avatar121',
    ),
    prepareWeaponArt(),
  ])
  const metal = finish('dark'),
    fabric = grain('cloth'),
    wood = finish('wood'),
    satin = finish('satin'),
    matte = finish('matte')
  fabric.repeat.set(3, 3)
  const normal = texture((c) => {
    const a = c.createImageData(512, 512)
    for (let i = 0; i < a.data.length; i += 4)
      a.data.set(
        [100 + Math.random() * 56, 100 + Math.random() * 56, 250, 255],
        i,
      )
    c.putImageData(a, 0, 0)
  })
  normal.colorSpace = T.NoColorSpace
  root.traverse((o) => {
    if (o.userData.name) o.name = o.userData.name
    if (!(o instanceof T.Mesh)) return
    const m = o.material
    if (m.name === 'squad') return
    m.map =
      m.name === 'skin'
        ? null
        : m.name === 'walnut'
          ? wood
          : m.metalness > 0.3
            ? metal
            : fabric
    m.normalMap = normal
    m.normalScale.setScalar(m.metalness > 0.3 ? 0.1 : 0.52)
    // These are purely render-material presets, shared by first- and
    // third-person models. Their distinct highlights keep the plain finish
    // legible even at reduced mobile resolution.
    switch (m.name) {
      case 'walnut':
        m.color.set(0x9b6946)
        m.metalness = 0
        m.roughness = 0.6
        m.normalScale.setScalar(0.13)
        break
      case 'blued':
        m.color.set(0x42464a)
        m.roughness = 0.45
        break
      case 'oxide':
        m.color.set(0x242528)
        m.roughness = 0.64
        break
      case 'milled':
        m.color.set(0x66696b)
        m.map = satin
        m.roughness = 0.35
        break
      case 'rubber':
        m.color.set(0x232427)
        m.map = matte
        m.roughness = 0.83
        m.normalScale.setScalar(0.14)
        break
      case 'satin':
        m.color.set(0x90979b)
        m.map = satin
        m.roughness = 0.38
        m.normalScale.setScalar(0.04)
        break
      case 'honed':
        m.color.set(0xc0c6c8)
        m.map = satin
        m.roughness = 0.24
        m.normalScale.setScalar(0.035)
        break
    }
    if (o instanceof T.SkinnedMesh) o.frustumCulled = false
  })
  // Local procedural textile maps, shared by every NPC of the two teams.
  // Non-synthetic cloth detail and understated multi-scale dye variation.
  const uniform = (desert: boolean) =>
    texture((c) => {
      const n = c.canvas.width,
        a = c.createImageData(n, n)
      let seed = 81257
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
          const u = (x / n) * 2 * Math.PI,
            v = (y / n) * 2 * Math.PI
          const patch =
            Math.sin(u * 3 + Math.sin(v * 4) * 0.7) +
            0.4 * Math.cos(v * 5 + Math.cos(u * 2))
          const weave =
            Math.sin((x + y) * Math.PI * 0.5) *
            Math.cos((x - y) * Math.PI * 0.5)
          const l =
            221 +
            patch * (desert ? 9 : 6) +
            weave * 4 +
            (seed / 4294967296 - 0.5) * 13
          a.data.set([l, l, l, 255], 4 * (x + y * n))
        }
      c.putImageData(a, 0, 0)
    }, 128)
  const ctTextile = uniform(false),
    tTextile = uniform(true)
  ctTextile.repeat.set(3, 3)
  tTextile.repeat.set(3, 3)
  for (const name of ['ct', 't'])
    root.getObjectByName(name)?.traverse((o) => {
      if (
        !(o instanceof T.Mesh) ||
        !(o.material instanceof T.MeshStandardMaterial)
      )
        return
      const m = o.material
      if (!/^npc-(trousers|jacket|carrier|seam)/.test(m.name)) return
      m.map = name === 'ct' ? ctTextile : tTextile
      m.normalMap = normal
      m.normalScale.setScalar(0.14)
      m.roughness = 0.92
      m.metalness = 0
    })
  // The same names occur on uniforms (e.g. oxide equipment details), so
  // material copies are scoped strictly to the three old prop roots.
  const steelFinish = propAlbedo('steel'),
    polymerFinish = propAlbedo('polymer'),
    brushedFinish = propAlbedo('brushed'),
    woodFinish = propAlbedo('wood')
  const micro = propMicro()
  const weaponMaterials = new Map<
    T.MeshStandardMaterial,
    T.MeshStandardMaterial
  >()
  for (const prop of root.children.filter((node) =>
    /^gun[012]$/.test(node.name),
  )) {
    prop.traverse((o) => {
      if (
        !(o instanceof T.Mesh) ||
        !(o.material instanceof T.MeshStandardMaterial)
      )
        return
      const original = o.material
      let m = weaponMaterials.get(original)
      if (!m) {
        m = original.clone()
        m.map = steelFinish
        m.normalMap = micro.normal
        m.roughnessMap = micro.rough
        m.normalScale.setScalar(0.24)
        switch (m.name) {
          case 'walnut':
            m.color.set(0x82604a)
            m.map = woodFinish
            m.metalness = 0
            m.roughness = 0.69
            m.normalScale.setScalar(0.18)
            break
          case 'blued':
            m.color.set(0x373d40)
            m.metalness = 0.69
            m.roughness = 0.55
            break
          case 'oxide':
            m.color.set(0x282c2d)
            m.map = polymerFinish
            m.metalness = 0.26
            m.roughness = 0.81
            break
          case 'milled':
            m.color.set(0x626568)
            m.map = brushedFinish
            m.metalness = 0.71
            m.roughness = 0.49
            break
          case 'rubber':
            m.color.set(0x252728)
            m.map = polymerFinish
            m.metalness = 0
            m.roughness = 0.94
            m.normalScale.setScalar(0.38)
            break
          case 'satin':
            m.color.set(0x828b8f)
            m.map = brushedFinish
            m.metalness = 0.82
            m.roughness = 0.55
            m.normalScale.setScalar(0.07)
            break
          case 'honed':
            m.color.set(0xa6abad)
            m.map = brushedFinish
            m.metalness = 0.82
            m.roughness = 0.4
            m.normalScale.setScalar(0.04)
            break
        }
        m.needsUpdate = true
        weaponMaterials.set(original, m)
      }
      o.material = m
    })
  }
  return (name: string) => clone(root.children.find((o) => o.name === name)!)
}
export type Kit = Awaited<ReturnType<typeof kit>>
const wave = (t: number, a: number, b: number) => {
  const s = clamp((t - a) / (b - a))
  return s * s * (3 - 2 * s)
}
// Low-amplitude variation restores material definition on small phone screens
// while avoiding harsh per-pixel sparkle. Each reload uses the same texture.
function viewSurface(leather: boolean) {
  return texture((c) => {
    const a = c.createImageData(256, 256)
    let seed = 6294
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        const noise = seed / 4294967296 - 0.5
        const broad =
          Math.sin(x * 0.047 + Math.sin(y * 0.04)) * Math.cos(y * 0.055)
        const second =
          Math.sin(x * 0.19 + Math.sin(y * 0.1) * 1.3) * Math.cos(y * 0.14)
        const pores = noise < -0.46 ? -5 : 0
        const twill =
          Math.sin(((x + y) * Math.PI) / 4) * Math.cos(((x - y) * Math.PI) / 8)
        const val = leather
          ? 211 + broad * 9 + second * 8 + noise * 28 + twill * 15
          : 230 + broad * 8 + second * 3 + noise * 12 + pores
        const i = (y * 256 + x) * 4
        a.data.set([val, val, val, 255], i)
      }
    c.putImageData(a, 0, 0)
  }, 256)
}
// Filtered cloth relief. The two diagonal fibre directions alternate over
// and under at the crossings. Mipmaps prevent shimmer on the fingertips.
function wovenNormal() {
  const size = 128
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = ((x + y) * Math.PI) / 4,
        v = ((x - y) * Math.PI) / 8
      const a = 47 * Math.cos(u) * Math.cos(v),
        b = 24 * Math.sin(u) * Math.sin(v)
      pixels.set([128 + a - b, 128 + a + b, 239, 255], 4 * (x + y * size))
    }
  const tile = new T.DataTexture(pixels, size, size)
  tile.generateMipmaps = true
  tile.magFilter = T.LinearFilter
  tile.minFilter = T.LinearMipmapLinearFilter
  tile.wrapS = tile.wrapT = T.RepeatWrapping
  tile.needsUpdate = true
  return tile
}
export class View {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(60, 1, 0.01, 4)
  rig = new T.Group()
  pieces
  arms
  private bladeHands: HandPose[]
  private stockHand: T.Object3D
  private supportHand: HandPose
  private propId = ''
  private equippedArtKey = ''
  private holdingObjective = false
  private heldUtility: Exclude<ArenaPropKind, 'objective'> | null = null
  showObjective(holding: boolean) {
    this.holdingObjective = holding
  }
  showUtility(kind: Exclude<ArenaPropKind, 'objective'> | null) {
    this.heldUtility = kind
  }
  private variants = new Map<
    string,
    {
      gun: T.Group
      muzzle: [number, number, number]
      mag?: T.Object3D
      fresh?: T.Object3D
      home?: T.Vector3
      pair?: [ReturnType<typeof pairedPart>, ReturnType<typeof pairedPart>]
      stockGrip?: boolean
      pump?: T.Object3D
      barrels?: T.Object3D
      loads?: { shell: T.Object3D; seated: number }[]
      feed?: T.Object3D
      rounds?: T.Object3D
      support?: Point
      primary?: Point
      muzzleUncovered?: [number, number, number]
      sil?: T.Object3D
      silHome?: T.Vector3
      magContact?: [number, number, number]
      bolt?: T.Object3D
      trigger?: T.Object3D
      cylinder?: T.Object3D
    }
  >()
  private activeVariant: ReturnType<View['variants']['get']>
  private twinHand: T.Object3D | null = null
  // Resolve the current firing hand even when the simulation emits a shot
  // before the next render. The previous wrist can be on the opposite side.
  private muzzle(w: Arsenal, point: T.Vector3) {
    const v = this.activeVariant
    if (!v) return point.set(0, 0, -45)
    point.fromArray(
      !w.silencer && v.muzzleUncovered ? v.muzzleUncovered : v.muzzle,
    )
    if (v.pair) {
      const pivot = v.pair[w.lastHand === 'left' ? 1 : 0].pivot
      point.applyQuaternion(pivot.quaternion).add(pivot.position)
    }
    if (v.barrels) point.x = w.mag.ammo % 2 ? 1.31 : -1.31
    return point
  }
  smokePoint(w: Arsenal) {
    return this.muzzle(w, new V()).applyMatrix4(this.rig.matrixWorld)
  }
  lagX = 0
  lagY = 0
  team = -1
  private motionTime = -1
  private lowering = false
  private departureY = 0
  // Save the last rendered pose, including any interrupted reload. The
  // inventory and cooldown switch immediately on the simulation side.
  lowerWeapon() {
    this.lowering = !!this.propId && !this.propId.startsWith('carry-')
    this.departureY = this.rig.position.y
  }
  private carryStart = -Infinity
  private verticalBlend = 0
  private walkBlend = 0
  private runBlend = 0
  private landingBlend = 0
  private up = new V()
  private right = new V()
  private forward = new V()
  private cuffRotation = new T.Quaternion()
  private armMatrix = new T.Matrix4()
  private wrist = new Wrist()
  private lastVisual = ''
  private lastAction = ''
  private lastProgress = 1
  private transitionStart = -Infinity
  private previousRigPosition = new V()
  private previousRigRotation = new T.Quaternion()
  private previousLeftPosition = new V()
  private previousLeftRotation = new T.Quaternion()
  flash = new T.PointLight(0xff9d41, 0, 55)
  flare: T.Sprite
  constructor(make: Kit) {
    this.scene.add(this.rig)
    this.scene.add(new T.HemisphereLight(0xe0edff, 0x76604d, 0.95))
    const sun = new T.DirectionalLight(0xffedcd, 2.85)
    sun.position.set(-5, 6, 0.5)
    this.scene.add(sun)
    const rim = new T.DirectionalLight(0xb9d7ff, 1.08)
    rim.position.set(4, 2.5, -4)
    this.scene.add(rim)
    // main.ts assigns its existing PMREM texture to both scenes. Do not
    // allocate another environment or shadow pass for the close-up rig.
    this.scene.environmentIntensity = 0.83
    this.rig.scale.setScalar(0.01)
    this.pieces = [0, 1, 2].map((i) => {
      const gun = make('gun' + i),
        l = make(i === 1 ? 'leftEagle' : 'left2'),
        r = make(i === 2 ? 'right2' : 'rightEagle')
      l.name = 'left' + i
      r.name = 'right' + i
      this.rig.add(gun, l, r)
      const mag = gun.getObjectByName('mag'),
        fresh = mag?.clone()
      if (fresh) gun.add(fresh)
      return {
        gun,
        l,
        r,
        mag,
        fresh,
        home: mag?.position.clone(),
        bolt: gun.getObjectByName('bolt'),
        sil: gun.getObjectByName('sil'),
        trigger: gun.getObjectByName('trigger'),
      }
    })
    this.bladeHands = [
      new HandPose(this.pieces[2].l),
      new HandPose(this.pieces[2].r),
    ]
    this.bladeHands[1].knifeSocket()
    this.stockHand = make('stockHand')
    this.supportHand = new HandPose(this.pieces[0].l)
    this.rig.add(this.stockHand)
    this.arms = [make('sleeve'), make('sleeve')]
    const materials = new Map<T.Material, T.Material>()
    const skinDetail = viewSurface(false),
      leatherDetail = viewSurface(true),
      weave = wovenNormal()
    for (const root of [this.rig, ...this.arms])
      root.traverse((o) => {
        if (o instanceof T.Mesh) {
          if (!materials.has(o.material))
            materials.set(o.material, o.material.clone())
          o.material = materials.get(o.material)!
          if (o.material.name === 'skin') {
            o.material.map = skinDetail
            o.material.roughness = 0.87
            o.material.normalScale.setScalar(0.08)
          } else if (o.material.name === 'nail') {
            o.material.map = skinDetail
            o.material.normalScale.setScalar(0.03)
          } else if (o.material.name === 'leather') {
            o.material.map = leatherDetail
            o.material.roughness = 0.77
            o.material.metalness = 0
            o.material.normalMap = weave
            o.material.normalScale.setScalar(0.58)
          } else if (o.material.name === 'fabric') {
            o.material.normalMap = weave
            o.material.normalScale.setScalar(0.46)
            o.material.roughness = 0.93
          } else if (o.material.name === 'thread') {
            o.material.color.set(0x736e61)
            o.material.roughness = 0.85
          } else if (o.material.name === 'rubber') {
            o.material.roughness = 0.64
            o.material.normalScale.setScalar(0.34)
          }
        }
      })
    this.rig.add(...this.arms, this.flash)
    const map = texture((c) => {
      const g = c.createRadialGradient(256, 256, 2, 256, 256, 245)
      g.addColorStop(0, 'white')
      g.addColorStop(0.21, '#ffd680')
      g.addColorStop(1, '#ff760000')
      c.fillStyle = g
      c.fillRect(0, 0, 512, 512)
    })
    this.flare = new T.Sprite(
      new T.SpriteMaterial({
        map,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    this.rig.add(this.flare)
  }
  update(w: Arsenal, p: Player, time: number, team: number) {
    const carried = this.holdingObjective ? 'objective' : this.heldUtility
    const objective = carried === 'objective'
    if (carried || w.action !== 'draw') this.lowering = false
    if (this.lowering && w.progress < 0.235) {
      this.rig.position.y = this.departureY - 0.51 * wave(w.progress, 0, 0.235)
      this.flare.visible = false
      this.flash.intensity = 0
      return
    }
    const entering = this.lowering ? 1 - wave(w.progress, 0.235, 0.58) : 0
    const i = carried ? 1 : w.slot,
      a = carried ? '' : w.action,
      t = w.progress
    const id = carried ? 'carry-' + carried : w.gun.id
    if (!carried) {
      const equipped = new Set(w.loadout.map((item) => item.id))
      equipped.add(id)
      const equippedKey = [...equipped].sort().join('|')
      if (equippedKey !== this.equippedArtKey) {
        this.equippedArtKey = equippedKey
        // Model geometry is generated locally when needed. Retire only old
        // held-item instances; utility art and shared material tiles stay
        // alive. Cloned decorative components can share vertex buffers.
        for (const [key, variant] of this.variants) {
          if (!key.startsWith('original-') || equipped.has(key.slice(9)))
            continue
          this.rig.remove(variant.gun)
          const unique = new Set<T.BufferGeometry>()
          variant.gun.traverse((o) => {
            if (o instanceof T.Mesh) unique.add(o.geometry)
          })
          unique.forEach((g) => g.dispose())
          this.variants.delete(key)
        }
      }
    }
    const visualKey = carried ? id : 'original-' + id
    if (this.propId !== visualKey) {
      this.propId = visualKey
      if (this.activeVariant) this.rig.remove(this.activeVariant.gun)
      let variant = this.variants.get(visualKey)
      if (!variant) {
        // The entire catalogue now uses original locally built art. A missing
        // registered item is an error, never an invisible or borrowed prop.
        const prop: {
          body: T.Group
          muzzle: Point
          support?: Point
          stockGrip?: boolean
          primary?: Point
          muzzleUncovered?: Point
          magContact?: Point
        } | null = carried
          ? { body: makeArenaProp(carried), muzzle: [0, 0, 0] }
          : makeHeldProp(id)
        if (!prop) throw new Error('Missing original game art: ' + id)
        if (carried) prop.body.scale.setScalar(objective ? 55 : 44)
        const mag =
          id === 'dualies' ? undefined : prop.body.getObjectByName('mag')
        const fresh = mag?.clone(),
          home = mag?.position.clone(),
          sil = prop.body.getObjectByName('sil')
        if (fresh) {
          fresh.visible = false
          prop.body.add(fresh)
        }
        let magContact = prop.magContact
        if (!magContact && mag) {
          // A virtual palm follows the visible decorative mesh via its local
          // art center rather than positions inherited from donor models.
          prop.body.updateMatrixWorld(true)
          const bounds = new T.Box3().setFromObject(mag)
          if (!bounds.isEmpty())
            magContact = mag
              .worldToLocal(bounds.getCenter(new V()))
              .toArray() as Point
        }
        variant = {
          gun: prop.body,
          muzzle: prop.muzzle,
          mag,
          fresh,
          home,
          stockGrip: prop.stockGrip,
          pump: prop.body.getObjectByName('pump'),
          barrels: prop.body.getObjectByName('barrels'),
          loads:
            id === 'sawedoff'
              ? ['shell-left', 'shell-right'].map((name) => {
                  const shell = prop.body.getObjectByName(name)!
                  return { shell, seated: shell.position.z }
                })
              : undefined,
          feed: prop.body.getObjectByName('shell-feed'),
          rounds: prop.body.getObjectByName('speed-loader'),
          pair:
            id === 'dualies'
              ? [
                  pairedPart(prop.body.getObjectByName('lead')!),
                  pairedPart(prop.body.getObjectByName('twin')!),
                ]
              : undefined,
          support: prop.support,
          primary: prop.primary,
          muzzleUncovered: prop.muzzleUncovered,
          sil,
          silHome: sil?.position.clone(),
          magContact,
          trigger: prop.body.getObjectByName('trigger'),
          bolt: prop.body.getObjectByName('bolt'),
          cylinder: prop.body.getObjectByName('cylinder'),
        }
        this.variants.set(visualKey, variant)
      }
      this.activeVariant = variant
      this.rig.add(variant.gun)
      // Publish an art status only after the actual local prop exists in-scene.
      const canvas = document.getElementById('game')
      if (canvas) {
        canvas.dataset.weaponId = id
        canvas.dataset.weaponArt = carried ? 'local-prop' : 'original'
      }
      if ((id === 'dualies' || objective) && !this.twinHand) {
        this.twinHand = clone(this.pieces[1].r)
        this.twinHand.scale.x *= -1
        this.rig.add(this.twinHand)
      }
    }
    const variant = this.activeVariant,
      dual = id === 'dualies',
      mirrored = dual || objective
    const fit = carried ? undefined : originalGripFits[id]
    const eagle = id === 'deagle'
    for (const [j, g] of this.pieces.entries()) {
      g.gun.visible = j === i && !variant
      g.l.visible = j === i && !mirrored
      g.r.visible = j === i
    }
    if (this.twinHand) this.twinHand.visible = mirrored
    const base = this.pieces[i]
    const stockGrip = !!variant?.stockGrip
    this.stockHand.visible = stockGrip
    if (stockGrip) base.r.visible = false
    const l = mirrored ? this.twinHand! : base.l,
      r = stockGrip ? this.stockHand : base.r
    const mag = variant ? variant.mag : base.mag
    const fresh = variant ? variant.fresh : base.fresh
    const home = variant ? variant.home : base.home
    const bolt = variant ? variant.bolt : base.bolt
    const sil = variant ? variant.sil : base.sil
    const trigger = variant ? variant.trigger : base.trigger
    const load = a === 'reload' && w.since >= w.cycleDuration,
      ak = i === 0,
      blade = i === 2
    const grip = load
      ? wave(t, 0.03, ak ? 0.23 : 0.19) - wave(t, 0.71, 0.94)
      : 0
    const pull = load ? wave(t, 0.26, 0.45) - wave(t, 0.51, 0.69) : 0
    const rack = load && w.empty ? wave(t, 0.72, 0.8) - wave(t, 0.89, 0.99) : 0
    const draw = a === 'draw' ? 1 - wave(t, 0, 0.98) : 0
    const check = a === 'inspect' ? Math.sin(Math.PI * t) ** 2 : 0
    const slash = a === 'slash' ? Math.sin(Math.PI * Math.pow(t, 0.68)) ** 2 : 0

    // Interrupted cosmetic clips return from their last visible pose instead
    // of teleporting the entire model. A different prop always starts its
    // own authored draw, so its hands can never blend through old geometry.
    if (
      visualKey !== this.lastVisual ||
      time < this.motionTime ||
      a === 'draw'
    ) {
      this.transitionStart = -Infinity
    } else if (
      a !== this.lastAction &&
      this.lastAction &&
      // A completed action already ends in the idle pose. After a dropped
      // frame, never blend an open hinge or a displaced magazine back in.
      t < 1 &&
      this.lastProgress < 0.96
    ) {
      this.previousRigPosition.copy(this.rig.position)
      this.previousRigRotation.copy(this.rig.quaternion)
      this.previousLeftPosition.copy(l.position)
      this.previousLeftRotation.copy(l.quaternion)
      this.transitionStart = time
    }
    if (
      visualKey !== this.lastVisual &&
      (carried || this.lastVisual?.startsWith('carry-'))
    )
      this.carryStart = time
    const liftItem = 1 - wave(time - this.carryStart, 0, 0.19)
    this.lastVisual = visualKey
    this.lastAction = a
    this.lastProgress = t
    const settle = Number.isFinite(this.transitionStart)
      ? wave(time, this.transitionStart, this.transitionStart + 0.11)
      : 1
    const dt =
      this.motionTime < 0 ? 1 / 60 : clamp(time - this.motionTime, 0, 0.1)
    this.motionTime = time
    const ease = 1 - Math.exp(-10 * dt)
    this.verticalBlend +=
      (clamp(p.vy, -5, 5) - this.verticalBlend) * (1 - Math.exp(-16 * dt))
    this.walkBlend +=
      (clamp(p.speed / 5) * (p.ground ? 1 : 0.2) - this.walkBlend) * ease
    this.runBlend +=
      (clamp((p.speed / w.gun.speed - 0.74) * 4) - this.runBlend) * ease
    this.landingBlend += (p.land - this.landingBlend) * (1 - Math.exp(-19 * dt))
    const focus = a === 'inspect' ? wave(t, 0, 0.19) - wave(t, 0.81, 1) : 0
    const bob = this.walkBlend * (1 - 0.7 * focus),
      run = this.runBlend * (1 - 0.91 * focus)
    // Superimpose the short tail of the preceding shot. Rapid fire must
    // never snap the prop to zero displacement on the next trigger tick.
    const single = !carried && !blade && !dual
    const impulse = single ? punch(w.since) : 0
    const k = single ? impulse + punch(w.previousShot) : 0
    const lever = !!bolt && (id === 'awp' || id === 'scout')
    const cycling = lever && w.since < w.cycleDuration
    const handle = cycling
      ? wave(w.since, 0.018, 0.175) - wave(w.since, 0.58, 0.75)
      : 0
    const compact = w.gun.category === 'smgs'
    const lift = stockGrip
      ? 0.037
      : compact
        ? 0.015
        : id === 'm249'
          ? 0.016
          : ak
            ? 0.021
            : id === 'deagle' || id === 'revolver'
              ? 0.054
              : 0.036
    const travel = stockGrip ? 1.28 : compact ? 0.74 : ak ? 1 : 0.86
    const breath =
      Math.sin(time * 2.1) * (i === 0 ? 0.16 : i === 1 ? 0.19 : 0.24)
    const [x, y, z, rx, ry, rz] = objective
      ? [2, -9.5, -47, 0.5, -0.1, 0.02]
      : carried
        ? [13, -11.5, -35, 0.12, -0.16, -0.05]
        : dual
          ? readyPose(id)!
          : pose(w)
    const framing = fit?.framing ?? [0, 0, 0]
    // Leave room for both hands and the displaced decorative magazine in a
    // single-sidearm close-up. The entire visual rig stays together.
    const sidearmCloseup = i === 1 && !carried && !dual ? grip : 0
    // Move a long stock away from the screen edge as it turns broadside.
    const longArtCloseup =
      id === 'm4a1' || id === 'm16'
        ? Math.max(check, grip * 0.55)
        : id === 'ak47'
          ? check * 1.47
          : 0
    const frameBlend = 1 - 0.28 * Math.max(check, draw)
    const stride = Math.sin(p.phase)
    const pace = blade ? 1.04 : ak ? 0.54 : 0.75
    this.rig.position
      .set(
        x +
          framing[0] * frameBlend +
          pace * stride * bob +
          this.lagX -
          2.4 * sidearmCloseup -
          3.8 * longArtCloseup +
          1.65 * handle,
        y +
          framing[1] * frameBlend +
          3.8 * sidearmCloseup +
          1.8 * longArtCloseup +
          breath -
          0.48 * bob * Math.cos(p.phase * 2) -
          run * (blade ? 2 : 1.6) +
          k * 0.22 -
          p.duck * 0.76 +
          this.landingBlend * 17 -
          this.verticalBlend * 0.27 -
          23 * liftItem -
          36 * entering,
        z +
          framing[2] * frameBlend +
          k * travel +
          run * (ak ? 2 : 4) -
          8.5 * sidearmCloseup -
          8.8 * longArtCloseup -
          4.65 * handle,
      )
      .multiplyScalar(0.01)
    this.rig.rotation.set(
      rx -
        0.32 * liftItem +
        k * lift -
        run * (blade ? 0.156 : ak ? 0.12 : 0.09) +
        this.lagY,
      ry + run * (blade ? 0.22 : ak ? 0.19 : 0.06) + 0.16 * handle,
      rz + pace * 0.046 * bob * stride + (ak ? 0 : 0.004) * k - 0.23 * handle,
      'YXZ',
    )
    if (settle < 1) {
      this.rig.position.lerp(this.previousRigPosition, 1 - settle)
      this.rig.quaternion.slerp(this.previousRigRotation, 1 - settle)
    }
    if (sil && variant?.silHome) {
      sil.position.copy(variant.silHome)
      sil.rotation.set(0, 0, 0)
      sil.visible = w.silencer
    }
    if (trigger) trigger.rotation.x = -impulse * 0.28
    if (bolt && !dual) {
      // A sidearm stays locked back until the replacement magazine seats.
      const locked = !ak && w.mag.ammo === 0
      bolt.position.z = locked
        ? 3 * (load ? 1 - wave(t, 0.79, 0.87) : 1)
        : slideTravel(w.since) * 3.2 + rack * wave(t, 0.81, 0.865) * 7
    }
    const cycle =
      !load && !check
        ? wave(w.since, 0.115, 0.29) - wave(w.since, 0.32, 0.49)
        : 0
    if (bolt && lever) {
      const age = !load && !check ? w.since : 10
      const lift = wave(age, 0.14, 0.22) - wave(age, 0.49, 0.58)
      bolt.rotation.z =
        -0.49 *
        (lift +
          (load && w.empty ? wave(t, 0.8, 0.83) - wave(t, 0.92, 0.96) : 0))
      bolt.position.z =
        6.9 *
        (wave(age, 0.19, 0.31) -
          wave(age, 0.36, 0.53) +
          rack * wave(t, 0.81, 0.865))
    }
    if (variant?.pump) {
      variant.pump.position.z = 5.3 * cycle
      if (bolt) bolt.position.z = 5.1 * cycle + rack * 4.5
    }
    if (variant?.barrels) {
      variant.barrels.rotation.x = load
        ? -0.61 * (wave(t, 0.04, 0.31) - wave(t, 0.69, 0.91))
        : 0
      variant.loads?.forEach(({ shell, seated }, i) => {
        const missing = w.mag.ammo <= i
        const hasReplacement = w.mag.ammo + w.mag.reserve > i
        const u = t - 0.032 * i
        const lift =
          load && missing ? wave(u, 0.17, 0.34) - wave(u, 0.49, 0.66) : 0
        shell.visible =
          !missing || (load && (u < 0.36 || (hasReplacement && u > 0.46)))
        shell.position.z = seated + lift * (u < 0.4 ? 2.36 : 3.88)
      })
    }
    if (variant?.feed) variant.feed.visible = false
    if (variant?.rounds) {
      const loose = load ? wave(t, 0.26, 0.38) - wave(t, 0.53, 0.68) : 0
      variant.rounds.position.z = loose * 3.6
      variant.rounds.visible = !load || t < 0.39 || t > 0.49
    }
    if (variant?.cylinder) {
      const open = load
        ? wave(t, 0.12, 0.31) - wave(t, 0.73, 0.93)
        : check * 0.74
      variant.cylinder.position.x = -3.76 * open
      variant.cylinder.rotation.z =
        Math.PI * ((load ? 2 * wave(t, 0.33, 0.71) : 0) - k / 3)
    }
    if (mag && fresh && home) {
      // Hide the exchange below the screen while the support palm swaps
      // the two rigid props. A long top-fed clip needs a wider exit arc.
      const exchange = load ? wave(t, 0.368, 0.47) - wave(t, 0.495, 0.605) : 0
      for (const part of [mag, fresh]) {
        part.visible = part === mag ? !load || t < 0.48 : load && t >= 0.48
        part.position.copy(home)
        if (id === 'p90') {
          // Slide the top magazine back under its bridge, lift clear, then
          // arc it out to the support side. The glove uses this same path.
          const lift = load ? wave(t, 0.29, 0.37) - wave(t, 0.54, 0.64) : 0
          const arc = load ? wave(t, 0.32, 0.46) - wave(t, 0.51, 0.6) : 0
          const back = load ? wave(t, 0.25, 0.34) - wave(t, 0.59, 0.69) : 0
          part.position.add(
            new V(-17 * arc, 6 * lift - 13 * arc, 14 * back - 10 * arc),
          )
          part.rotation.x = 0.18 * lift - 0.73 * arc
        } else if (id === 'mp7' || id === 'mac10') {
          // Follow the raked grip until the upper edge clears the glove.
          const away = wave(pull, 0.69, 1)
          part.position.add(
            new V(-6 * away, -18.5 * pull - 37 * exchange, 3.7 * pull),
          )
          part.rotation.x = 0.27 * away
        } else if (id === 'm249') {
          const away = wave(pull, 0.32, 1)
          part.position.add(
            new V(-9.8 * away, -16.3 * pull - 32 * exchange, 2 * pull),
          )
          part.rotation.z = -0.29 * away
          if (part.visible) {
            // Both props share buffers, so only the visible box may update
            // the draw range. The incoming belt can be shorter than seven.
            const belt = part.getObjectByName('belt')!
            const links = Math.min(
              7,
              w.mag.ammo + (part === fresh ? w.mag.reserve : 0),
            )
            belt.rotation.y =
              ((Math.PI * 0.57) / 6) * (1 - wave(w.since, 0, 0.087))
            for (const mesh of belt.children) {
              if (mesh instanceof T.Mesh)
                mesh.geometry.setDrawRange(
                  0,
                  (mesh.geometry.attributes.position.count / 7) * links,
                )
            }
          }
        } else {
          const rear = id === 'famas'
          part.position.add(
            new V(
              -pull * (rear ? 13 : ak ? 6 : 3.8),
              -pull * (ak ? 25 : 17),
              pull * (rear ? -4 : ak ? 6 : 3),
            ),
          )
          part.rotation.x = pull * (rear ? 0.13 : ak ? 0.61 : 0)
        }
      }
    }
    const anchors = grips[i]
    r.rotation.set(...(fit?.rightTilt ?? [0, 0, 0]))
    r.scale.set(...(fit?.rightScale ?? [1, 1, 1]))
    l.scale.set(...(fit?.leftScale ?? [1, 1, 1]))
    if (mirrored) l.scale.set(-r.scale.x, r.scale.y, r.scale.z)
    r.position.fromArray(variant?.primary ?? anchors.right)
    l.position.fromArray(variant?.support ?? anchors.left)
    l.rotation.set(...(fit?.leftTilt ?? [0, 0, 0]))
    if (variant && ak && !variant.support)
      l.position.z = Math.max(l.position.z, variant.muzzle[2] * 0.53)
    if (variant?.primary && !variant.support && i === 1 && !dual)
      l.position.add(
        new V(...variant.primary).sub(new V().fromArray(anchors.right)),
      )
    if (fit) {
      r.position.add(new V(...fit.right))
      l.position.add(new V(...fit.left))
      // Single sidearm support follows the same corrected right palm.
      if (i === 1 && !dual) l.position.add(new V(...fit.right))
    }
    const restSupport = l.position.clone()
    if (dual && variant?.pair) {
      l.position.copy(r.position)
      l.rotation.set(r.rotation.x, -r.rotation.y, -r.rotation.z)
      posePair(variant.pair[0], r, w, false, time, settle)
      posePair(variant.pair[1], l, w, true, time, settle)
    }
    if (variant?.pump) l.position.z += variant.pump.position.z
    if (variant?.barrels) {
      const hinge = variant.barrels
      l.position
        .sub(hinge.position)
        .applyQuaternion(hinge.quaternion)
        .add(hinge.position)
      l.quaternion.premultiply(hinge.quaternion)
    }
    const inverse = this.rig.quaternion.clone().invert()
    const toRig = (point: T.Vector3) =>
      point.addScaledVector(this.rig.position, -100).applyQuaternion(inverse)
    if (objective) {
      // Both palms support the front corners of an abstract arena token.
      r.position.set(13.45, -2.3, 4.7)
      r.rotation.set(0.16, 0.88, 0.13)
      l.position.set(-13.45, -2.3, 4.7)
      l.rotation.set(0.16, -0.88, -0.13)
    } else if (carried) {
      const round = carried === 'he'
      const tall = carried === 'molotov' || carried === 'incendiary'
      r.position.set(
        round ? 1.38 : 1,
        tall ? -3.2 : round ? -1.5 : -2.4,
        round ? 1.4 : 0.6,
      )
      r.rotation.set(0.03, 0.24, 0.08)
      l.position.set(-19 - liftItem * 3, -6.9 - liftItem * 8 + breath, 2.1)
      l.rotation.set(0.28, -0.48, 0.18)
    } else if (blade) {
      // Start the free hand a beat after the right. During the pass the
      // index pad follows a point on the flat, even while the player runs.
      const withdraw =
        a === 'slash' ? wave(t, 0, 0.225) - wave(t, 0.76, 0.98) : 0
      const trace =
        a === 'inspect' ? wave(t, 0.28, 0.49) - wave(t, 0.663, 0.793) : 0
      const slide = a === 'inspect' ? wave(t, 0.468, 0.65) : 0
      const free = this.bladeHands[0]
      free.relax(time, slash, trace)
      l.position.copy(
        toRig(
          new V(
            -19.96 - stride * bob - 6 * withdraw - check * 1.5,
            -12.18 + breath - 2 * run - 11 * withdraw - 7 * draw - check * 3,
            -26.35 + withdraw * 3,
          ),
        ),
      )
      l.quaternion
        .setFromEuler(
          new T.Euler(
            0.27 + trace * 0.46,
            -0.64 + stride * 0.05 * bob + trace * 0.21,
            0.46 + 0.26 * slash + trace * 0.15,
            'YXZ',
          ),
        )
        .premultiply(inverse)
      if (trace > 0) {
        const point = new V(1.02, 0, -20.71 + slide * 5.84)
        l.position.lerp(
          point.sub(free.indexTip().applyQuaternion(l.quaternion)),
          trace,
        )
      }
    } else if (dual) {
      // Each mirrored palm stays with its own screen prop.
    } else if (sil && w.adjustingSilencer) {
      // The gesture plays in reverse on attachment. Align the glove to
      // the moving part until both pass below the bottom of the view.
      const u = a === 'attach' ? 1 - t : t
      const grasp = wave(u, 0.01, 0.26) - wave(u, 0.81, 1)
      const twist = wave(u, 0.265, 0.5)
      const lift = wave(u, 0.5, 0.62)
      const stow = wave(u, 0.58, 0.81)
      sil.visible = u < 0.81
      sil.rotation.set(-0.49 * stow, 0.38 * stow, 0.82 * twist)
      sil.position.add(
        new V(-12 * stow, -55 * stow, 17 * stow - 6.5 * lift - 0.56 * twist),
      )
      const palm = new V(-0.49, -2.32, -5.05)
        .applyQuaternion(sil.quaternion)
        .add(sil.position)
      l.position.lerp(palm, grasp)
      l.position.x -= 9 * Math.sin(grasp * Math.PI)
      l.position.y -= 4 * Math.sin(grasp * Math.PI)
      const rotate = new T.Quaternion().setFromEuler(
        new T.Euler(0.48, -0.35, -0.44, 'ZYX'),
      )
      l.quaternion.slerp(rotate.premultiply(sil.quaternion), grasp)
    } else if (load && mag) {
      if (fit && variant?.magContact && id !== 'ak47' && id !== 'usp') {
        const target = new V(...variant.magContact)
          .multiply(mag.scale)
          .applyQuaternion(mag.quaternion)
          .add(mag.position)
        // The support palm follows the existing animated decorative part
        // using its own contact point, instead of an unrelated common offset.
        l.position.lerp(target, grip)
        const reachArc = Math.sin(grip * Math.PI)
        const top = id === 'p90'
        const wide =
          top ||
          id === 'famas' ||
          id === 'm249' ||
          id === 'mp7' ||
          id === 'mac10'
        l.position.x -= reachArc * (wide ? 10 : ak ? 3.5 : 2.2)
        if (top) l.position.y += reachArc * 4.8
        // After the part returns, the off hand settles on the annotated
        // resting point. No reaching through the original art mesh.
        l.position.lerp(restSupport, rack * 0.72)
        l.rotation.set(
          fit.leftTilt[0] +
            (top ? 0.28 * mag.rotation.x : ak ? 0.24 : -0.24) *
              grip *
              (1 - rack),
          fit.leftTilt[1] + (top ? 0.12 : ak ? -0.14 : 0) * grip * (1 - rack),
          fit.leftTilt[2] + (top ? -0.91 : ak ? 0.28 : 0.2) * grip * (1 - rack),
        )
      } else {
        const target = new V(...(ak ? [0, -8, -1.6] : [0, -8.7, 1.2]))
          .applyQuaternion(mag.quaternion)
          .add(mag.position)
        l.position.lerp(target, grip)
        l.position.x -= Math.sin(grip * Math.PI) * (ak ? 9 : 5)
        l.position.lerp(
          new V(
            ak ? 5 : 0,
            ak ? 3 : 1.4,
            (ak ? -14 : 0) + (bolt?.position.z ?? 0),
          ),
          rack,
        )
        l.position.y += Math.sin(Math.PI * rack) * 12
        l.rotation.set(
          ak ? pull * 0.23 : -0.21 * grip,
          ak ? -0.15 * grip : 0,
          ak ? grip * 0.32 : 0.13 * grip,
        )
      }
    } else if (load && variant?.barrels) {
      // Hold the fore-end as the hinge opens. Reach across the open
      // breech only while seating the two replacements.
      const press = wave(t, 0.46, 0.54) - wave(t, 0.64, 0.75)
      l.position.lerp(new V(-3, 4.7, -5.27), press)
      l.position.x -= 5.79 * Math.sin(press * Math.PI)
      l.rotation.x -= 0.62 * press
      l.rotation.z += 0.52 * press
    } else if (load && variant?.feed) {
      const reach = wave(t, 0.04, 0.19) - wave(t, 0.78, 0.96)
      const phase = w.feedProgress(),
        u = phase % 1
      const push = wave(u, 0.11, 0.73) - wave(u, 0.78, 1)
      const shell = variant.feed
      shell.visible = phase > 0 && u > 0.04 && u < 0.76
      shell.position.set(
        -2.51 + 2.51 * push,
        -6.84 + 5.25 * push,
        -6.64 - 6.72 * push,
      )
      shell.rotation.x = -0.26 * (1 - push)
      shell.rotation.y = 0.23 * (1 - push)
      l.position.lerp(
        new V(-2.91 + 1.66 * push, -7.75 + 4.19 * push, -8.25 - 5.31 * push),
        reach,
      )
      l.position.x -= 4 * Math.sin(reach * Math.PI)
      l.rotation.set(0.17 * reach, -0.24 * reach, (0.55 - 0.33 * push) * reach)
    } else if (load && variant?.rounds) {
      const take = wave(t, 0.24, 0.34) - wave(t, 0.39, 0.45)
      const insert = wave(t, 0.42, 0.51) - wave(t, 0.69, 0.78)
      const reach = take + insert
      l.position.lerp(new V(-5.3, -1.47, variant.rounds.position.z - 1), reach)
      l.position.y -= 4.45 * Math.sin(reach * Math.PI)
      l.position.x -= 3.9 * Math.sin(reach * Math.PI)
      l.rotation.z += 0.86 * reach
    } else if (load && variant) {
      // Generic animation for models without a detachable arcade token.
      l.position.x -= (fit ? 1.25 : 2.4) * Math.sin(Math.PI * t)
      l.position.y -= (fit ? 0.65 : 2.1) * Math.sin(Math.PI * t)
      l.position.z += (fit ? 1.8 : 4.5) * Math.sin(2 * Math.PI * t)
    } else if (!ak) {
      const loose = Math.max(check, draw)
      // Retreat the off hand fully at the inspection peak instead of leaving
      // detached-looking fingertips along the viewport edge. Draw uses a
      // shorter travel and settles the wrist before the prop comes to rest.
      // Inspect from one hand: release the support glove toward the edge in
      // camera space, rather than the rotating prop space (which used to
      // sweep a stray thumb across the bottom of the display).
      const retraction = Math.max(wave(loose, 0.1, 0.55), draw)
      l.position.lerp(toRig(new V(-13.5, -42, -24)), retraction)
      l.rotation.z += retraction * 0.38
      l.rotation.x += retraction * 0.15
    } else if (draw > 0) {
      // When a new art prop enters screen, its off palm settles a fraction
      // later. Keep the primary palm glued to its authored fit.
      const arriving = draw * draw
      l.position.addScaledVector(new V(-2.8, -5.2, 2.1), arriving)
      l.rotation.z += arriving * 0.17
    }
    const holdLever = lever ? (cycling ? handle : rack) : 0
    if (ak) this.supportHand.support(id, Math.sin(grip * Math.PI), holdLever)
    if (bolt && holdLever) {
      // The glove leaves the fore-end on an outside arc and follows the
      // lever in both rotation and translation, including on an empty reload.
      const contact = holdLever
      const knob = new V(...boltKnob)
        .applyQuaternion(bolt.quaternion)
        .add(bolt.position)
      const reach = knob.add(new V(-1.47, 1.05, -0.21))
      l.position.lerp(reach, contact)
      l.position.x -= 7.8 * Math.sin(contact * Math.PI)
      const hold = new T.Quaternion().setFromEuler(
        new T.Euler(0.23, -0.39, 0.28 + bolt.rotation.z * 0.73),
      )
      l.quaternion.slerp(hold, contact)
    }
    if (settle < 1 && !mirrored) {
      l.position.lerp(this.previousLeftPosition, 1 - settle)
      l.quaternion.slerp(this.previousLeftRotation, 1 - settle)
    }
    if (blade) {
      this.bladeHands[1].gripKnife(1 - 0.12 * draw)
    }
    for (const [j, h] of [l, r].entries()) {
      const arm = this.arms[j]
      if (blade) {
        arm.position
          .copy(this.bladeHands[j].palm.position)
          .applyQuaternion(h.quaternion)
          .add(h.position)
        // Keep the cuff fixed to the hand, including its roll. A moving
        // elbow follows the metacarpal axis instead of forcing the palm
        // to double back towards a stationary point under the camera.
        const yaw = j ? 0.46 : -0.076
        this.up.set(Math.sin(yaw), 0, Math.cos(yaw))
        this.right.set(Math.cos(yaw), 0, -Math.sin(yaw))
        this.forward.crossVectors(this.right, this.up)
        arm.quaternion
          .copy(h.quaternion)
          .multiply(this.bladeHands[j].palm.quaternion)
          .multiply(
            this.cuffRotation.setFromRotationMatrix(
              this.armMatrix.makeBasis(this.right, this.up, this.forward),
            ),
          )
        arm.scale.set(1, 1, 1)
        continue
      }
      const end = new V(
        ...(viewElbow(id, j === 0) ?? viewElbows[mirrored && !j ? 2 : i][j]),
      )
      if (j === 0 && sil && w.adjustingSilencer)
        end.x -= 24 * (wave(t, 0, 0.21) - wave(t, 0.8, 1))
      const cradle = ak && j === 0
      const mount = cradle
        ? wristMounts.cradle
        : j === 0 && !mirrored
          ? wristMounts.brace
          : stockGrip
            ? wristMounts.stock
            : wristMounts.pistol
      this.wrist.fit(
        arm,
        h,
        toRig(end),
        mount,
        cradle ? this.supportHand.palm : undefined,
      )
      if (ak && !j) continue
      for (let f = 0; f < 4; f++) {
        const joint = h.getObjectByName('digit' + f + '1')!
        joint.rotation.z = 0
        joint.rotation.y =
          carried && !objective
            ? j
              ? f === 0
                ? 0.38
                : carried === 'he'
                  ? -0.07
                  : 0.04
              : -0.48 - f * 0.06
            : j === 0 && !dual
              ? -0.44 * Math.sin(grip * Math.PI)
              : f === 0
                ? (dual
                    ? punch(j === 0 ? w.sinceLeft : w.sinceRight)
                    : impulse) * 0.28
                : (fit?.fingerCurl ?? 0)
        joint.rotation.x = 0
        h.getObjectByName('digit' + f + '2')!.rotation.y = 0
      }
      if (j || mirrored)
        h.getObjectByName('thumb1')!.rotation.x = palmFits[id]?.[3] ?? 0
    }
    if (eagle) {
      // Uncurl only after the support hand has left. The web and index
      // retain the prop while the other fingers fan out for the side view.
      const show =
        a === 'inspect' ? wave(t, 0.215, 0.39) - wave(t, 0.55, 0.72) : 0
      for (let f = 1; f <= 3; f++) {
        const prefix = 'digit' + f
        const reach = show * (1.08 - 0.078 * f)
        r.getObjectByName(prefix + '1')!.rotation.set(
          (1.68 - f) * 0.077 * show,
          -0.923 * reach,
          0,
        )
        r.getObjectByName(prefix + '2')!.rotation.y = -1.107 * reach
      }
      r.getObjectByName('thumb1')!.rotation.x = show * 0.181
      r.getObjectByName('digit01')!.rotation.y = impulse * 0.165
    }
    this.muzzle(w, this.flash.position)
    this.flare.position.copy(this.flash.position)
    const flash = 1 - wave(w.since, 0.014, 0.052)
    this.flare.visible = flash > 0 && !blade && !carried
    const suppressed =
      (id === 'usp' && w.silencer) || id === 'm4a1' || id === 'mac10'
    const flashSize = suppressed
      ? 5
      : w.gun.category === 'shotguns'
        ? 17
        : i === 1 || compact
          ? 10
          : 14
    this.flash.intensity = this.flare.visible ? flashSize * 5.2 * flash : 0
    this.flare.scale.setScalar(flashSize * flash)
    this.rig.updateMatrixWorld()
    if (this.team === team) return
    this.team = team
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        const m = o.material

        if (m.name === 'skin') m.color.set(team ? 0x997565 : 0xaf8976)
        if (m.name === 'fabric') m.color.set(team ? 0x8e816b : 0x1e2c39)
        if (m.name === 'leather') m.color.set(team ? 0x38352e : 0x33363a)
      }
    })
  }
}
