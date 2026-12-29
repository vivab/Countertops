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
              ? 146 + 36 * ((x + y) % 2) + 72 * n
              : 186 + 69 * n
        a.data.set([l, l, l, 255], i)
      }
    c.putImageData(a, 0, 0)
    if (style === 'metal')
      for (let i = 0; i < 130; i++) {
        let x = Math.random() * 512,
          y = Math.random() * 512
        c.strokeStyle = '#ffffff91'
        c.lineWidth = 0.85
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x + Math.random() * 8, y + Math.random() * 40)
        c.stroke()
      }
  })
}
export async function kit() {
  const root = (
    await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'kit.glb')
  ).scene
  const metal = grain('metal'),
    fabric = grain('cloth'),
    wood = grain('wood')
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
    m.map = m.name === 'walnut' ? wood : m.metalness > 0.3 ? metal : fabric
    m.normalMap = normal
    m.normalScale.setScalar(m.metalness > 0.3 ? 0.15 : 0.52)
    if (o instanceof T.SkinnedMesh) o.frustumCulled = false
  })
  return (name: string) => clone(root.children.find((o) => o.name === name)!)
}
export type Kit = Awaited<ReturnType<typeof kit>>
const wave = (t: number, a: number, b: number) => {
  const s = clamp((t - a) / (b - a))
  return s * s * (3 - 2 * s)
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
  flash = new T.PointLight(0xff9d41, 0, 55)
  flare: T.Sprite
  constructor(make: Kit) {
    this.scene.add(this.rig)
    this.scene.add(new T.HemisphereLight(0xfffaff, 0x939097, 1.25))
    const sun = new T.DirectionalLight(0xffe6bb, 2.1)
    sun.position.set(-4, 7, 3)
    this.scene.add(sun)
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
    for (const root of [this.rig, ...this.arms])
      root.traverse((o) => {
        if (o instanceof T.Mesh) {
          if (!materials.has(o.material))
            materials.set(o.material, o.material.clone())
          o.material = materials.get(o.material)!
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
    const { gun, l, r, mag, fresh, home, bolt, sil, trigger } = this.pieces[i]
    const load = a === 'reload',
      ak = i === 0,
      blade = i === 2
    const grip = load ? wave(t, 0.03, 0.23) - wave(t, 0.71, 0.94) : 0
    const pull = load ? wave(t, 0.26, 0.45) - wave(t, 0.51, 0.69) : 0
    const rack = load && w.empty ? wave(t, 0.72, 0.8) - wave(t, 0.89, 0.99) : 0
    const draw = a === 'draw' ? 1 - wave(t, 0, 0.98) : 0
    const check = a === 'inspect' ? Math.sin(Math.PI * t) ** 2 : 0
    const slash = a === 'slash' ? Math.sin(Math.PI * Math.pow(t, 0.68)) ** 2 : 0
    const swing = slash * (w.strike === 0 ? -1 : 1)
    const bob = clamp(p.speed / 5) * (p.ground ? 1 : 0.2)
    const run = clamp((p.speed / w.gun.speed - 0.74) * 4)
    const k = this.kick,
      breath = Math.sin(time * 2.7) * 0.22
    this.rig.position.set(
      (ak ? 14 : blade ? 19 : 10) * 0.01 +
        (0.72 * Math.sin(p.phase) * bob + this.lagX - 10 * check - 14 * swing) *
          0.01,
      (-13.75 +
        breath -
        0.59 * bob * Math.cos(p.phase * 2) -
        draw * 30 -
        1.6 * run +
        2.7 * check +
        1.55 * k +
        5 * grip -
        1.7 * p.duck +
        p.land * 17 -
        p.vy * 0.31 +
        slash * 6) *
        0.01,
      ((ak ? -33 : blade ? -38 : -48) +
        k * 4.4 -
        6 * check -
        9 * grip -
        slash * 16) *
        0.01,
    )
    this.rig.rotation.set(
      (ak ? 0.054 : 0.105) +
        k * 0.137 +
        0.4 * draw -
        0.26 * run +
        this.lagY +
        check * (blade ? 0.6 : 0.24) +
        0.07 * grip +
        swing * 0.4,
      (ak ? 0.213 : 0.131) +
        0.31 * run +
        (ak ? 0.67 : 0.96) * check +
        0.37 * grip +
        (blade ? 0.64 : 0) +
        swing * 1.1,
      -0.047 +
        0.022 * bob * Math.sin(p.phase) -
        0.51 * draw -
        0.66 * grip +
        check * Math.sin(t * 5) * 1.21 +
        0.46 * swing,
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
    r.position.set(1, -6.9, 1)
    if (blade) {
      r.position.set(0.9, 0.2, 0)
      r.rotation.x = Math.PI / 2
    }
    const base = ak
      ? new V(0, 0, -31)
      : blade
        ? new V(-38, -6, -19)
        : new V(-2, -8, -1)
    l.position.copy(base)
    if (load && mag) {
      l.position.lerp(
        mag.position.clone().add(ak ? new V(0, -8, -2) : new V(-2, -9, 0)),
        grip,
      )
      l.position.x -= Math.sin(grip * Math.PI) * 9
      l.position.lerp(
        new V(ak ? 4 : -3, 3, (ak ? -14 : 0) + bolt!.position.z),
        rack,
      )
      l.position.y += Math.sin(Math.PI * rack) * 12
    }
    l.rotation.set(
      ak ? pull * 0.61 : 0,
      blade ? -0.47 : 0,
      ak ? grip * 0.32 : blade ? -0.63 : 0,
    )
    for (const [j, h] of [l, r].entries()) {
      const wrist = new V(...(j === 0 && ak ? [-4, -2, 4] : [0, -1, 4]))
        .applyQuaternion(h.quaternion)
        .add(h.position)
      const arm = this.arms[j]
      arm.position.copy(wrist)
      const dir = new V(j ? 25 : -50, -13, 22).sub(wrist)
      arm.quaternion.setFromUnitVectors(new V(0, 1, 0), dir.normalize())
      arm.scale.y = j ? 1.38 : 2.26
      for (let f = 0; f < 4; f++) {
        const b = h.getObjectByName('digit' + f + '1')!
        b.rotation.y =
          j === 0 ? -0.44 * Math.sin(grip * Math.PI) : f === 0 ? k * 0.28 : 0
      }
    }
    this.flash.position.set(0, ak ? 0 : 0.66, ak ? -65 : w.silencer ? -33 : -18)
    this.flare.position.copy(this.flash.position)
    this.flare.visible = k > 0.63 && !blade
    this.flash.intensity = this.flare.visible ? 220 * k : 0
    this.flare.scale.setScalar(i === 1 && w.silencer ? 5 : 21 * k)
    this.rig.updateMatrixWorld()
    this.smokePoint.copy(this.flash.position).applyMatrix4(this.rig.matrixWorld)
    if (this.team === team) return
    this.team = team
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        const m = o.material
        if (m.name === 'fabric') m.color.set(team ? 0xaf9e80 : 0x293d54)
        if (m.name === 'leather') m.color.set(team ? 0x222020 : 0x514b3d)
      }
    })
  }
}
