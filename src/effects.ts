import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, texture } from './models'
import { fillShot, shotDuration, shotKey } from './shot-sound'
import type { WeaponDef } from './weapon-catalog'
import type { Surface } from './range'
const rand = () => Math.random() - 0.5
// Reuse two small, hollow profiles across the entire physics pool.
function casing(red: boolean) {
  const outline = red
    ? [
        [0, -23],
        [8, -23],
        [8, -21],
        [7, -21],
        [7, -12],
        [7, -11],
        [7, 22],
        [6, 22],
        [6, 16],
        [0, 16],
      ]
    : [
        [0, -20],
        [6, -20],
        [6, -18],
        [5, -18],
        [5, -16],
        [6, -16],
        [5.7, 13],
        [4.4, 16],
        [4.4, 20],
        [3.6, 20],
        [3.6, 15],
        [0, 15],
      ]
  const geometry = new T.LatheGeometry(
    outline.map(([x, y]) => new T.Vector2(x * 0.001, y * 0.001)),
    10,
  )
  const colors: number[] = []
  const gold = new T.Color(0xbf9248),
    hull = new T.Color(0x93231a),
    inside = new T.Color(0x2d2015)
  for (let j = 0; j <= 10; j++)
    for (let i = 0; i < outline.length; i++) {
      const color =
        i >= outline.length - 2 ? inside : red && i >= 5 ? hull : gold
      colors.push(color.r, color.g, color.b)
    }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return geometry
}
export class Effects {
  private regular = casing(false)
  private hull = casing(true)
  shells
  dust
  marks
  index = 0
  mark = 0
  shell = 0
  constructor(scene: T.Scene, world: R.World) {
    const brass = new T.Mesh(
      this.regular,
      new T.MeshStandardMaterial({
        vertexColors: true,
        metalness: 0.63,
        roughness: 0.37,
      }),
    )
    this.shells = Array.from({ length: 18 }, () => {
      const mesh = brass.clone()
      mesh.visible = false
      scene.add(mesh)
      const body = world.createRigidBody(
        R.RigidBodyDesc.dynamic().setEnabled(false).setCcdEnabled(true),
      )
      world.createCollider(
        R.ColliderDesc.cylinder(0.021, 0.01)
          .setRestitution(0.45)
          .setCollisionGroups(0x00040001),
        body,
      )
      return { mesh, body, life: 0 }
    })
    const map = texture((c) => {
      const g = c.createRadialGradient(256, 256, 1, 256, 256, 250)
      g.addColorStop(0, 'white')
      g.addColorStop(1, '#ffffff00')
      c.fillStyle = g
      c.fillRect(0, 0, 512, 512)
    })
    this.dust = Array.from({ length: 68 }, () => {
      const mesh = new T.Sprite(
        new T.SpriteMaterial({ map, depthWrite: false, transparent: true }),
      )
      mesh.visible = false
      scene.add(mesh)
      return { mesh, v: new V(), life: 0, spark: false }
    })
    const hole = new T.Mesh(
      new T.CircleGeometry(0.016, 9),
      new T.MeshBasicMaterial({
        color: 0x433830,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    )
    this.marks = Array.from({ length: 50 }, () => {
      const m = hole.clone()
      m.visible = false
      scene.add(m)
      return m
    })
  }
  // A new round must not keep debris or active physics from the previous one.
  // Reuse the fixed pools instead of allocating resources on every reset.
  reset() {
    this.index = this.mark = this.shell = 0
    for (const s of this.shells) {
      s.life = 0
      s.mesh.visible = false
      s.body.setEnabled(false)
    }
    for (const p of this.dust) {
      p.life = 0
      p.v.set(0, 0, 0)
      p.mesh.visible = false
    }
    for (const m of this.marks) m.visible = false
  }
  eject(cam: T.Camera, left = false, weapon?: WeaponDef) {
    const side = left ? -1 : 1
    const s = this.shells[this.shell++ % this.shells.length]
    s.mesh.geometry = weapon?.category === 'shotguns' ? this.hull : this.regular
    s.mesh.scale.y =
      weapon?.slot === 1 || weapon?.category === 'smgs' ? 0.61 : 1
    s.body.setEnabled(true)
    s.life = 2.3
    s.mesh.visible = true
    s.body.setTranslation(
      cam.localToWorld(new V(side * 0.21, -0.08, -0.56)),
      true,
    )
    s.body.setLinvel(
      new V(side * (1.48 + rand()), 1.7 + rand(), -0.32).applyQuaternion(
        cam.quaternion,
      ),
      true,
    )
    s.body.setAngvel(new V(12, 21, 34), true)
  }
  burst(point: T.Vector3, type?: Surface, n?: R.Vector) {
    if (n && type !== 'target') {
      const m = this.marks[this.mark++ % 50]
      m.visible = true
      m.scale.setScalar(type === 'steel' ? 0.78 : 1)
      m.position.copy(point).addScaledVector(n, 0.002)
      m.lookAt(point.clone().add(n))
    }
    for (let i = 0; i < (type ? 8 : 3); i++) {
      const p = this.dust[this.index++ % 68]
      p.mesh.visible = true
      p.mesh.position.copy(point)
      p.spark = type === 'steel' || type === 'target'
      p.mesh.material.color.set(
        p.spark
          ? 0xffbe40
          : type === 'wood'
            ? 0xad7c4c
            : type
              ? 0xc1b3a5
              : 0xced3da,
      )
      p.life = p.spark ? 0.29 : 0.56
      p.v
        .set(rand(), Math.random(), rand())
        .multiplyScalar(p.spark ? 4 : type ? 1 : 0.27)
    }
  }
  update(dt: number) {
    for (const s of this.shells)
      if (s.life > 0) {
        s.life -= dt
        s.mesh.position.copy(s.body.translation())
        s.mesh.quaternion.copy(s.body.rotation())
        if (s.life <= 0) {
          s.body.setEnabled(false)
          s.mesh.visible = false
        }
      }
    for (const p of this.dust)
      if (p.life > 0) {
        p.life -= dt
        p.mesh.position.addScaledVector(p.v, dt)
        if (p.spark) p.v.y -= dt * 9
        p.mesh.scale.setScalar(p.spark ? 0.062 : 0.014 + (0.56 - p.life) * 0.49)
        p.mesh.material.opacity = p.spark ? 1 : p.life * 0.77
        if (p.life <= 0) p.mesh.visible = false
      }
  }
}
let audio: AudioContext
export function unlock() {
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
}
const buffers = new Map<string, AudioBuffer>()
export function fireSound(
  gun: WeaponDef,
  silencer: boolean,
  left: boolean,
  remote?: { gain: number; pan: number },
) {
  if (!audio || gun.slot === 2) return
  const key = shotKey(gun, silencer)
  let clip = buffers.get(key)
  if (!clip) {
    clip = audio.createBuffer(
      1,
      Math.floor(audio.sampleRate * shotDuration(key)),
      audio.sampleRate,
    )
    fillShot(key, clip.getChannelData(0), clip.sampleRate)
    buffers.set(key, clip)
  }
  const source = audio.createBufferSource()
  source.buffer = clip
  source.playbackRate.value = 1 + 0.048 * rand()
  if (remote) {
    const gain = audio.createGain()
    gain.gain.value = remote.gain
    source.connect(gain)
    if (audio.createStereoPanner) {
      const p = audio.createStereoPanner()
      p.pan.value = remote.pan
      gain.connect(p).connect(audio.destination)
    } else gain.connect(audio.destination)
  } else if (gun.id === 'dualies' && audio.createStereoPanner) {
    const pan = audio.createStereoPanner()
    pan.pan.value = left ? -0.37 : 0.37
    source.connect(pan).connect(audio.destination)
  } else source.connect(audio.destination)
  source.start()
}

export function sound(kind: string) {
  if (!audio) return
  const feedback =
    kind === 'confirmed' || kind === 'precision' || kind === 'contact'
  const brush = kind === 'brush'
  const fabric = kind === 'cloth'
  const length = brush ? 0.412 : fabric ? 0.283 : kind === 'knife' ? 0.18 : 0.09
  let b = buffers.get(kind)
  if (!b) {
    b = audio.createBuffer(
      1,
      Math.floor(audio.sampleRate * length),
      audio.sampleRate,
    )
    const a = b.getChannelData(0)
    const hz = kind === 'out' ? 5800 : kind === 'in' ? 3100 : 6700
    for (let i = 0; i < a.length; i++) {
      const t = i / audio.sampleRate
      if (feedback) {
        const freq =
          kind === 'confirmed' ? 1240 : kind === 'precision' ? 1810 : 910
        const phase = 2 * Math.PI * freq * t
        a[i] =
          (0.31 * rand() * Math.exp(-t * 230) +
            0.47 * Math.sin(phase) +
            0.17 * Math.sin(phase * 1.52)) *
          Math.exp(-t * (kind === 'confirmed' ? 55 : 92))
        continue
      }
      if (fabric || brush) {
        // A soft pass of fabric and a much finer fingertip scrape.
        // Taper both ends so the break between motions stays quiet.
        const env = Math.sin((Math.PI * i) / a.length) ** 2
        const grain = brush
          ? 0.69 + 0.18 * Math.sin(t * 90) + 0.1 * Math.sin(t * 340)
          : 1
        a[i] = rand() * env * grain
        continue
      }
      a[i] = (rand() + Math.sin(t * hz) * 0.36) * Math.exp((-6 * t) / length)
    }
    buffers.set(kind, b)
  }
  const source = audio.createBufferSource(),
    filter = audio.createBiquadFilter(),
    gain = audio.createGain()
  if (brush) filter.type = 'bandpass'
  filter.frequency.value = brush
    ? 3270
    : fabric
      ? 1350
      : kind === 'knife'
        ? 900
        : 6100
  gain.gain.value = feedback ? 0.21 : brush ? 0.087 : fabric ? 0.165 : 0.29
  source.buffer = b
  source.connect(filter).connect(gain).connect(audio.destination)
  source.start()
}
