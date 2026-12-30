import { prepareWeaponArt } from './weapon-finishes'
import { pose } from './motion'
import {
  DUAL_LANE,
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
  const [{scene: root}] = await Promise.all([
    new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'kit.glb?v=avatar08'),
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
  const uniform = (desert: boolean) => texture(c => {
    const n=c.canvas.width, a=c.createImageData(n,n);
    let seed=81257;
    for(let y=0;y<n;y++) for(let x=0;x<n;x++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const u=x/n*2*Math.PI,v=y/n*2*Math.PI;
      const patch=Math.sin(u*3+Math.sin(v*4)*0.7)+0.4*Math.cos(v*5+Math.cos(u*2));
      const weave=Math.sin((x+y)*Math.PI*0.5)*Math.cos((x-y)*Math.PI*0.5);
      const l=221+patch*(desert?9:6)+weave*4+(seed/4294967296-0.5)*13;
      a.data.set([l,l,l,255],4*(x+y*n));
    }
    c.putImageData(a,0,0);
  },128)
  const ctTextile=uniform(false),tTextile=uniform(true)
  ctTextile.repeat.set(3,3);tTextile.repeat.set(3,3)
  for(const name of ['ct','t']) root.getObjectByName(name)?.traverse(o=>{
    if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial))return
    const m=o.material
    if(!/^npc-(trousers|jacket|carrier|seam)/.test(m.name)) return
    m.map=name==='ct'?ctTextile:tTextile
    m.normalMap=normal
    m.normalScale.setScalar(0.14)
    m.roughness=0.92
    m.metalness=0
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
        const val = leather
          ? 215 + broad * 11 + second * 5 + noise * 18
          : 239 + broad * 9 + second * 3 + noise * 12 + pores
        const i = (y * 256 + x) * 4
        a.data.set([val, val, val, 255], i)
      }
    c.putImageData(a, 0, 0)
  }, 256)
}
export class View {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(60, 1, 0.01, 4)
  rig = new T.Group()
  pieces
  arms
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
      twin?: T.Object3D
      support?: Point
      primary?: Point
      muzzleUncovered?: [number, number, number]
      sil?: T.Object3D
      magContact?: [number, number, number]
      bolt?: T.Object3D
      trigger?: T.Object3D
      cylinder?: T.Object3D
      twinBolt?: T.Object3D
      twinMag?: T.Object3D
      twinMagHome?: T.Vector3
    }
  >()
  private activeVariant: ReturnType<View['variants']['get']>
  private twinHand: T.Object3D | null = null
  smokePoint = new V()
  kick = 0
  lagX = 0
  lagY = 0
  team = -1
  private motionTime = -1
  private walkBlend = 0
  private runBlend = 0
  private landingBlend = 0
  private up = new V()
  private right = new V()
  private forward = new V()
  private armMatrix = new T.Matrix4()
  private handRight = new V()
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
        l = make('left' + i),
        r = make('right' + i)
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
    this.arms = [make('sleeve'), make('sleeve')]
    const materials = new Map<T.Material, T.Material>()
    const skinDetail = viewSurface(false),
      leatherDetail = viewSurface(true)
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
          } else if (o.material.name === 'leather') {
            o.material.map = leatherDetail
            o.material.roughness = 0.8
            o.material.normalScale.setScalar(0.18)
          } else if (o.material.name === 'rubber') {
            o.material.roughness = 0.84
            o.material.normalScale.setScalar(0.18)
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
          if (!key.startsWith('original-') || equipped.has(key.slice(9))) continue
          this.rig.remove(variant.gun)
          const unique = new Set<T.BufferGeometry>()
          variant.gun.traverse(o => {
            if (o instanceof T.Mesh) unique.add(o.geometry)
          })
          unique.forEach(g => g.dispose())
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
          primary?: Point
          muzzleUncovered?: Point
          magContact?: Point
        } | null = carried
          ? { body: makeArenaProp(carried), muzzle: [0, 0, 0] }
          : makeHeldProp(id)
        if (!prop) throw new Error('Missing original game art: ' + id)
        if (carried) prop.body.scale.setScalar(objective ? 55 : 44)
        const mag = prop.body.getObjectByName('mag')
        const fresh = mag?.clone(), home = mag?.position.clone()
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
            magContact = mag.worldToLocal(bounds.getCenter(new V())).toArray() as Point
        }
        variant = {
          gun: prop.body,
          muzzle: prop.muzzle,
          mag, fresh, home,
          twin: prop.body.getObjectByName('twin'),
          support: prop.support,
          primary: prop.primary,
          muzzleUncovered: prop.muzzleUncovered,
          sil: prop.body.getObjectByName('sil'),
          magContact,
          trigger: prop.body.getObjectByName('trigger'),
          bolt: prop.body.getObjectByName('bolt'),
          cylinder: prop.body.getObjectByName('cylinder'),
          twinBolt: prop.body.getObjectByName('twin')?.getObjectByName('bolt'),
          twinMag: prop.body.getObjectByName('twin')?.getObjectByName('mag'),
          twinMagHome: prop.body.getObjectByName('twin')?.getObjectByName('mag')?.position.clone(),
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
    for (const [j, g] of this.pieces.entries()) {
      g.gun.visible = j === i && !variant
      g.l.visible = j === i && !mirrored
      g.r.visible = j === i
    }
    if (this.twinHand) this.twinHand.visible = mirrored
    const base = this.pieces[i]
    const l = mirrored ? this.twinHand! : base.l,
      r = base.r
    const mag = variant ? variant.mag : base.mag
    const fresh = variant ? variant.fresh : base.fresh
    const home = variant ? variant.home : base.home
    const bolt = variant ? variant.bolt : base.bolt
    const sil = variant ? variant.sil : base.sil
    const trigger = variant ? variant.trigger : base.trigger
    const load = a === 'reload',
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
      this.lastProgress < 0.96
    ) {
      this.previousRigPosition.copy(this.rig.position)
      this.previousRigRotation.copy(this.rig.quaternion)
      this.previousLeftPosition.copy(l.position)
      this.previousLeftRotation.copy(l.quaternion)
      this.transitionStart = time
    }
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
    this.walkBlend +=
      (clamp(p.speed / 5) * (p.ground ? 1 : 0.2) - this.walkBlend) * ease
    this.runBlend +=
      (clamp((p.speed / w.gun.speed - 0.74) * 4) - this.runBlend) * ease
    this.landingBlend += (p.land - this.landingBlend) * (1 - Math.exp(-19 * dt))
    const bob = this.walkBlend,
      run = this.runBlend
    const k = carried ? 0 : this.kick,
      breath = Math.sin(time * 2.1) * (i === 0 ? 0.16 : i === 1 ? 0.19 : 0.24)
    const [x, y, z, rx, ry, rz] = objective
      ? [2, -9.5, -47, 0.5, -0.1, 0.02]
      : carried
        ? [13, -11.5, -35, 0.12, -0.16, -0.05]
        : dual && (a === 'inspect' || a === 'reload' || a === 'draw')
          ? // Paired art stays inside the same camera envelope in every
            // clip, rather than borrowing a wide single-prop side roll.
            [
              14.4 - 0.65 * check - 0.4 * grip,
              -6.1 + 1.65 * check - 2.0 * grip - 17 * draw,
              -35.6 - 8.5 * check - 5.4 * grip + 3.5 * draw,
              0.012 + 0.18 * check + 0.14 * grip + 0.34 * draw,
              -0.025 + 0.13 * Math.sin(2 * Math.PI * t) * check + 0.08 * grip,
              -0.048 + 0.07 * Math.sin(2 * Math.PI * t) * check + 0.07 * grip,
            ]
          : pose(w)
    const framing = fit?.framing ?? [0, 0, 0]
    // Leave room for both hands and the displaced decorative magazine in a
    // single-sidearm close-up. The entire visual rig stays together.
    const sidearmCloseup = i === 1 && !carried && !dual ? grip : 0
    // The longer original M4A1 art needs room during the profile turn;
    // keep the whole decorative silhouette and hands in the mobile image.
    const longArtCloseup = id === 'm4a1' ? Math.max(check, grip * 0.55) : 0
    const frameBlend = 1 - 0.28 * Math.max(check, draw)
    const stride = Math.sin(p.phase)
    const pace = blade ? 1.26 : ak ? 0.62 : 0.87
    this.rig.position
      .set(
        x + framing[0] * frameBlend + pace * stride * bob + this.lagX - 2.4 * sidearmCloseup - 3.8 * longArtCloseup,
        y +
          framing[1] * frameBlend +
          3.8 * sidearmCloseup +
          1.8 * longArtCloseup +
          breath -
          0.48 * bob * Math.cos(p.phase * 2) -
          run * (blade ? 2 : 1.6) +
          k * 1.11 -
          p.duck * 0.76 +
          this.landingBlend * 17 -
          p.vy * 0.31,
        z + framing[2] * frameBlend + k * (ak ? 4.1 : 2.9) + run * (ak ? 2 : 4) - 8.5 * sidearmCloseup - 8.8 * longArtCloseup,
      )
      .multiplyScalar(0.01)
    this.rig.rotation.set(
      rx +
        k * (ak ? 0.124 : 0.24) -
        run * (blade ? 0.31 : ak ? 0.16 : 0.09) +
        this.lagY,
      ry + run * (blade ? 0.22 : ak ? 0.19 : 0.06),
      rz + pace * 0.046 * bob * stride + (ak ? -0.06 : 0.04) * k,
      'YXZ',
    )
    if (settle < 1) {
      this.rig.position.lerp(this.previousRigPosition, 1 - settle)
      this.rig.quaternion.slerp(this.previousRigRotation, 1 - settle)
    }
    if (sil) sil.visible = w.silencer
    if (trigger) trigger.rotation.x = -k * 0.28
    if (bolt)
      bolt.position.z =
        (ak ? 0 : !w.mag.ammo && !load ? 3 : 0) +
        (dual && w.lastHand === 'left' ? 0 : k * 3.2) +
        rack * wave(t, 0.81, 0.865) * (ak ? 7 : 3)
    if (variant?.twinBolt) {
      variant.twinBolt.position.z = !w.mag.ammo && !load
        ? 3 : (w.lastHand === 'left' ? k * 3.2 : 0) + rack * 3
    }
    if (variant?.cylinder) {
      const open = load ? wave(t, .12, .31) - wave(t, .73, .93) : 0
      variant.cylinder.position.x = -3.76 * open
      variant.cylinder.rotation.z = Math.PI * (
        (load ? 2 * wave(t, .33, .71) : 0) - k / 3
      )
    }
    if (mag && fresh && home) {
      for (const part of [mag, fresh]) {
        part.visible = part === mag ? !load || t < 0.48 : load && t >= 0.48
        part.position
          .copy(home)
          .add(new V(-pull * (ak ? 6 : 3.8), -pull * (ak ? 25 : 17), pull * (ak ? 6 : 3)))
        part.rotation.x = pull * (ak ? 0.61 : 0)
      }
    }
    if (dual && variant?.twinMag && variant.twinMagHome) {
      // A paired visual reload follows the existing action clock, keeping
      // both mirrored fists attached to their own art throughout.
      const offset = load ? wave(t, 0.21, 0.42) - wave(t, 0.52, 0.73) : 0
      variant.twinMag.position
        .copy(variant.twinMagHome)
        .add(new V(4 * offset, -18 * offset, 3 * offset))
      variant.twinMag.rotation.x = 0.24 * offset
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
      l.position.add(new V(...variant.primary).sub(new V().fromArray(anchors.right)))
    if (fit) {
      r.position.add(new V(...fit.right))
      l.position.add(new V(...fit.left))
      // Single sidearm support follows the same corrected right palm.
      if (i === 1 && !dual) l.position.add(new V(...fit.right))
    }
    const restSupport = l.position.clone()
    if (dual) {
      const left = w.lastHand === 'left' ? k : 0
      const lift = load ? Math.sin(Math.PI * t) : 0
      const offX = DUAL_LANE - lift * 1.8
      variant!.twin!.position.set(
        offX,
        -0.8 - lift * 1.35,
        1 + left * 1.8 + lift * 2,
      )
      variant!.twin!.rotation.set(
        0.06 * grip,
        -0.2 * check * Math.sin(Math.PI * t) + 0.05 * grip,
        -0.12 * check - 0.085 * grip,
      )
      // The mirrored palm uses exactly the animated twin's local transform.
      // Independent decorative movement never separates palm and prop.
      l.position
        .copy(r.position)
        .applyQuaternion(variant!.twin!.quaternion)
        .add(variant!.twin!.position)
      l.rotation.set(r.rotation.x, -r.rotation.y, -r.rotation.z)
      l.quaternion.premultiply(variant!.twin!.quaternion)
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
      r.position.set(1, -2.6, 0.6)
      r.rotation.set(0.03, 0.24, 0.08)
      l.position.set(-15, -8.2, 2.1)
      l.rotation.set(0.28, -0.48, 0.18)
    } else if (blade) {
      // Keep the off hand in camera space. It retreats independently on contact.
      l.position.copy(
        toRig(
          new V(
            -18.9 - stride * bob - 5 * slash,
            -13.1 + breath - 2 * run - 4 * slash - 7 * draw,
            -37 + slash * 6 + check * 4,
          ),
        ),
      )
      l.quaternion
        .setFromEuler(
          new T.Euler(
            0.36 + check * 0.24,
            -0.56 + stride * 0.05 * bob,
            0.27 + 0.36 * slash,
            'YXZ',
          ),
        )
        .premultiply(inverse)
    } else if (dual) {
      // Each mirrored palm stays with its own screen prop.
    } else if (load && mag) {
      if (fit && variant?.magContact && id !== 'ak47' && id !== 'usp') {
        const target = new V(...variant.magContact)
          .multiply(mag.scale)
          .applyQuaternion(mag.quaternion)
          .add(mag.position)
        // The support palm follows the existing animated decorative part
        // using its own contact point, instead of an unrelated common offset.
        l.position.lerp(target, grip)
        l.position.x -= Math.sin(grip * Math.PI) * (ak ? 3.5 : 2.2)
        // After the part returns, the off hand settles on the annotated
        // resting point. No reaching through the original art mesh.
        l.position.lerp(restSupport, rack * 0.72)
        l.rotation.set(
          fit.leftTilt[0] + (ak ? 1.32 : -0.24) * grip * (1 - rack),
          fit.leftTilt[1] + (ak ? -0.4 : 0) * grip * (1 - rack),
          fit.leftTilt[2] + (ak ? 0.37 : 0.2) * grip * (1 - rack),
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
          ak ? pull * 0.61 : -0.21 * grip,
          ak ? -1.35 * grip : 0,
          ak ? grip * 0.32 : 0.13 * grip,
        )
      }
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
      const retraction = Math.max(wave(loose, 0.10, 0.55), draw)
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
    if (settle < 1 && !mirrored) {
      l.position.lerp(this.previousLeftPosition, 1 - settle)
      l.quaternion.slerp(this.previousLeftRotation, 1 - settle)
    }
    for (const [j, h] of [l, r].entries()) {
      const handAnchor =
        j === 0 && !mirrored ? anchors.support : anchors.trigger
      const wrist = new V()
        .fromArray(handAnchor)
        .multiply(h.scale)
        .applyQuaternion(h.quaternion)
        .add(h.position)
      const arm = this.arms[j]
      arm.position.copy(wrist)
      const elbow = toRig(new V(...viewElbows[mirrored && !j ? 2 : i][j]))
      const dir = elbow.sub(wrist)
      arm.scale.x = clamp(Math.abs(h.scale.x), 0.87, 1.07)
      arm.scale.z = clamp(Math.abs(h.scale.z), 0.9, 1.08)
      arm.scale.y = clamp(dir.length() / 32, 0.67, 1.65)
      // A stable camera-relative lateral axis avoids a sudden roll of the
      // cuff near vertical poses. Both forearms still start exactly at wrist.
      this.up.copy(dir).normalize()
      this.right.set(1, 0, 0).applyQuaternion(inverse)
      this.right.addScaledVector(this.up, -this.right.dot(this.up))
      if (this.right.lengthSq() < 0.01) {
        this.right.set(0, 0, 1).applyQuaternion(inverse)
        this.right.addScaledVector(this.up, -this.right.dot(this.up))
      }
      this.right.normalize()
      // Follow part of the rendered palm roll when its lateral axis is
      // stable. The camera axis remains the fallback near singular poses.
      this.handRight.set(1, 0, 0).applyQuaternion(h.quaternion)
      this.handRight.addScaledVector(this.up, -this.handRight.dot(this.up))
      if (this.handRight.lengthSq() > 0.06) {
        this.handRight.normalize()
        const alignment = this.handRight.dot(this.right)
        if (alignment < 0) this.handRight.negate()
        this.right.lerp(this.handRight, 0.38 * Math.abs(alignment)).normalize()
      }
      this.forward.crossVectors(this.right, this.up).normalize()
      arm.quaternion.setFromRotationMatrix(
        this.armMatrix.makeBasis(this.right, this.up, this.forward),
      )
      for (let f = 0; f < 4; f++) {
        const joint = h.getObjectByName('digit' + f + '1')!
        joint.rotation.y =
          j === 0 && !dual
            ? -0.44 * Math.sin(grip * Math.PI)
            : f === 0
              ? k * 0.28
              : (fit?.fingerCurl ?? 0)
        joint.rotation.x =
          blade && !j
            ? -0.24 * slash + 0.065 * Math.sin(time * 2.1 + f * 0.7)
            : 0
      }
    }
    this.flash.position.set(0, ak ? 0 : 0.66, ak ? -65 : w.silencer ? -33 : -18)
    if (variant)
      this.flash.position.fromArray(
        !w.silencer && variant.muzzleUncovered
          ? variant.muzzleUncovered
          : variant.muzzle,
      )
    if (dual && w.lastHand === 'left')
      this.flash.position.add(variant!.twin!.position)
    this.flare.position.copy(this.flash.position)
    this.flare.visible = k > 0.63 && !blade
    this.flash.intensity = this.flare.visible ? 220 * k : 0
    this.flare.scale.setScalar(id === 'usp' && w.silencer ? 5 : 21 * k)
    this.rig.updateMatrixWorld()
    this.smokePoint.copy(this.flash.position).applyMatrix4(this.rig.matrixWorld)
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
