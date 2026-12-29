import { pose } from './motion'
import { grips, viewElbows } from './grips'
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
        const grain =
          14 * u + Math.sin(v * 2) * 1.7 + Math.sin(v * 3) * 0.5
        const l =
          style === 'wood'
            ? 216 +
              12 * Math.sin(grain) +
              7 * Math.sin(grain * 3) +
              broad * 8 +
              n * 9
            : style === 'satin'
              ? 234 +
                5 * Math.sin(u * 49 + Math.sin(v * 2)) +
                broad * 4 +
                n * 8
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
export async function kit() {
  const root = (
    await new GLTFLoader().loadAsync(
      import.meta.env.BASE_URL + 'kit.glb?v=neutral6',
    )
  ).scene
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
  return (name: string) =>
    clone(root.children.find((o) => o.name === name)!)
}
export type Kit = Awaited<ReturnType<typeof kit>>
const wave = (t: number, a: number, b: number) => {
  const s = clamp((t - a) / (b - a))
  return s * s * (3 - 2 * s)
}
// A small, soft studio reflection map for the cosmetic first-person pass.
// This brightens existing surfaces without another real-time light pass or
// changing the lighting of the map and third-person actors.
function viewEnvironment() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const c = canvas.getContext('2d')!
  const g = c.createLinearGradient(0, 0, 0, 128)
  g.addColorStop(0, '#d2deee')
  g.addColorStop(0.35, '#8e9ba8')
  g.addColorStop(0.57, '#59616b')
  g.addColorStop(1, '#2b2521')
  c.fillStyle = g
  c.fillRect(0, 0, 256, 128)
  const glow = c.createRadialGradient(65, 34, 7, 65, 34, 57)
  glow.addColorStop(0, '#ffffff')
  glow.addColorStop(1, '#dbebff00')
  c.fillStyle = glow
  c.fillRect(0, 0, 256, 128)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.mapping = T.EquirectangularReflectionMapping
  return map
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
        const val = leather
          ? 204 + broad * 9 + noise * 28
          : 239 + broad * 7 + noise * 8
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
  flash = new T.PointLight(0xff9d41, 0, 55)
  flare: T.Sprite
  constructor(make: Kit) {
    this.scene.add(this.rig)
    this.scene.add(new T.HemisphereLight(0xe0edff, 0x76604d, 0.85))
    const sun = new T.DirectionalLight(0xfff0df, 2.25)
    sun.position.set(-6, 7, -2)
    this.scene.add(sun)
    const rim = new T.DirectionalLight(0xb9d7ff, 1.08)
    rim.position.set(3, 1, -4)
    this.scene.add(rim)
    this.scene.environment = viewEnvironment()
    this.scene.environmentIntensity = 0.58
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
            o.material.roughness = 0.78
            o.material.normalScale.setScalar(0.1)
          } else if (o.material.name === 'leather') {
            o.material.map = leatherDetail
            o.material.roughness = 0.66
            o.material.normalScale.setScalar(0.22)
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
    const i = w.slot,
      a = w.action,
      t = w.progress
    for (const [j, g] of this.pieces.entries())
      g.gun.visible = g.l.visible = g.r.visible = j === i
    const { gun, l, r, mag, fresh, home, bolt, sil, trigger } =
      this.pieces[i]
    const load = a === 'reload',
      ak = i === 0,
      blade = i === 2
    const grip = load
      ? wave(t, 0.03, ak ? 0.23 : 0.19) - wave(t, 0.71, 0.94)
      : 0
    const pull = load ? wave(t, 0.26, 0.45) - wave(t, 0.51, 0.69) : 0
    const rack =
      load && w.empty ? wave(t, 0.72, 0.8) - wave(t, 0.89, 0.99) : 0
    const draw = a === 'draw' ? 1 - wave(t, 0, 0.98) : 0
    const check = a === 'inspect' ? Math.sin(Math.PI * t) ** 2 : 0
    const slash =
      a === 'slash' ? Math.sin(Math.PI * Math.pow(t, 0.68)) ** 2 : 0

    const dt =
      this.motionTime < 0 ? 1 / 60 : clamp(time - this.motionTime, 0, 0.1)
    this.motionTime = time
    const ease = 1 - Math.exp(-10 * dt)
    this.walkBlend +=
      (clamp(p.speed / 5) * (p.ground ? 1 : 0.2) - this.walkBlend) * ease
    this.runBlend +=
      (clamp((p.speed / w.gun.speed - 0.74) * 4) - this.runBlend) * ease
    this.landingBlend +=
      (p.land - this.landingBlend) * (1 - Math.exp(-19 * dt))
    const bob = this.walkBlend,
      run = this.runBlend
    const k = this.kick,
      breath =
        Math.sin(time * 2.1) * (i === 0 ? 0.16 : i === 1 ? 0.19 : 0.24)
    const [x, y, z, rx, ry, rz] = pose(w)
    const stride = Math.sin(p.phase)
    const pace = blade ? 1.26 : ak ? 0.62 : 0.87
    this.rig.position
      .set(
        x + pace * stride * bob + this.lagX,
        y +
          breath -
          0.48 * bob * Math.cos(p.phase * 2) -
          run * (blade ? 2 : 1.6) +
          k * 1.11 -
          p.duck * 0.76 +
          this.landingBlend * 17 -
          p.vy * 0.31,
        z + k * (ak ? 4.1 : 2.9) + run * (ak ? 2 : 4),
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
    if (sil) sil.visible = w.silencer
    if (trigger) trigger.rotation.x = -k * 0.28
    if (bolt)
      bolt.position.z =
        (ak ? 0 : !w.mag.ammo && !load ? 3 : 0) +
        k * 3.2 +
        rack * wave(t, 0.81, 0.865) * (ak ? 7 : 3)
    if (mag && fresh && home) {
      for (const part of [mag, fresh]) {
        part.visible = part === mag ? !load || t < 0.48 : load && t >= 0.48
        part.position
          .copy(home)
          .add(new V(-pull * 6, -pull * 25, pull * (ak ? 6 : 5)))
        part.rotation.x = pull * (ak ? 0.61 : 0)
      }
    }
    const anchors = grips[i]
    r.position.fromArray(anchors.right)
    l.position.fromArray(anchors.left)
    l.rotation.set(0, 0, 0)
    const inverse = this.rig.quaternion.clone().invert()
    const toRig = (point: T.Vector3) =>
      point
        .addScaledVector(this.rig.position, -100)
        .applyQuaternion(inverse)
    if (blade) {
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
    } else if (load && mag) {
      const target = new V(...(ak ? [0, -8, -1.6] : [0, -8.7, 1.2]))
        .applyQuaternion(mag.quaternion)
        .add(mag.position)
      l.position.lerp(target, grip)
      l.position.x -= Math.sin(grip * Math.PI) * (ak ? 9 : 5)
      l.position.lerp(
        new V(ak ? 5 : 0, ak ? 3 : 1.4, (ak ? -14 : 0) + bolt!.position.z),
        rack,
      )
      l.position.y += Math.sin(Math.PI * rack) * 12
      l.rotation.set(
        ak ? pull * 0.61 : -0.21 * grip,
        ak ? -1.35 * grip : 0,
        ak ? grip * 0.32 : 0.13 * grip,
      )
    } else if (!ak) {
      const loose = Math.max(check, draw)
      l.position.addScaledVector(new V(-13, -23, 10), loose)
      l.rotation.z = loose * 0.64
    }
    for (const [j, h] of [l, r].entries()) {
      const wrist = new V()
        .fromArray(j === 0 ? anchors.support : anchors.trigger)
        .applyQuaternion(h.quaternion)
        .add(h.position)
      const arm = this.arms[j]
      arm.position.copy(wrist)
      const elbow = toRig(new V(...viewElbows[i][j]))
      const dir = elbow.sub(wrist)
      arm.scale.y = clamp(dir.length() / 32, 0.82, 1.65)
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
      this.forward.crossVectors(this.right, this.up).normalize()
      arm.quaternion.setFromRotationMatrix(
        this.armMatrix.makeBasis(this.right, this.up, this.forward),
      )
      for (let f = 0; f < 4; f++) {
        const joint = h.getObjectByName('digit' + f + '1')!
        joint.rotation.y =
          j === 0
            ? -0.44 * Math.sin(grip * Math.PI)
            : f === 0
              ? k * 0.28
              : 0
        joint.rotation.x =
          blade && !j
            ? -0.24 * slash + 0.065 * Math.sin(time * 2.1 + f * 0.7)
            : 0
      }
    }
    this.flash.position.set(
      0,
      ak ? 0 : 0.66,
      ak ? -65 : w.silencer ? -33 : -18,
    )
    this.flare.position.copy(this.flash.position)
    this.flare.visible = k > 0.63 && !blade
    this.flash.intensity = this.flare.visible ? 220 * k : 0
    this.flare.scale.setScalar(i === 1 && w.silencer ? 5 : 21 * k)
    this.rig.updateMatrixWorld()
    this.smokePoint
      .copy(this.flash.position)
      .applyMatrix4(this.rig.matrixWorld)
    if (this.team === team) return
    this.team = team
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        const m = o.material

        if (m.name === 'skin') m.color.set(team ? 0x9d694d : 0xb47e63)
        if (m.name === 'fabric') m.color.set(team ? 0x8e816b : 0x1e2c39)
        if (m.name === 'leather') m.color.set(team ? 0x39352f : 0x343b43)
      }
    })
  }
}
