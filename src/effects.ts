import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, texture } from './models'
import type { Surface } from './range'
const rand = () => Math.random() - 0.5
export class Effects {
  shells
  dust
  marks
  index = 0
  mark = 0
  shell = 0
  constructor(scene: T.Scene, world: R.World) {
    const brass = new T.Mesh(
      new T.CylinderGeometry(0.009, 0.009, 0.041, 8),
      new T.MeshStandardMaterial({
        color: 0xe6b04d,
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
      new T.CircleGeometry(0.039, 10),
      new T.MeshBasicMaterial({
        color: 0x211c18,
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
  eject(cam: T.Camera) {
    const s = this.shells[this.shell++ % this.shells.length]
    s.body.setEnabled(true)
    s.life = 2.3
    s.mesh.visible = true
    s.body.setTranslation(cam.localToWorld(new V(0.21, -0.08, -0.56)), true)
    s.body.setLinvel(
      new V(1.48 + rand(), 1.7 + rand(), -0.32).applyQuaternion(cam.quaternion),
      true,
    )
    s.body.setAngvel(new V(12, 21, 34), true)
  }
  burst(point: T.Vector3, type?: Surface, n?: R.Vector) {
    if (n && type !== 'target') {
      const m = this.marks[this.mark++ % 50]
      m.visible = true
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
export function sound(kind: string) {
  if (!audio) return
  const shot = kind === 'ak' || kind === 'usp',
    length = shot ? 0.32 : kind === 'knife' ? 0.18 : 0.09
  const b = audio.createBuffer(
    1,
    Math.floor(audio.sampleRate * length),
    audio.sampleRate,
  )
  const a = b.getChannelData(0)
  for (let i = 0; i < a.length; i++) {
    const t = i / audio.sampleRate,
      u = t / length
    a[i] =
      (rand() +
        Math.sin(
          t *
            (shot
              ? 740 - 480 * u
              : kind === 'out'
                ? 5800
                : kind === 'in'
                  ? 3100
                  : 6700),
        ) *
          0.36) *
      Math.exp(-u * 6)
  }
  const source = audio.createBufferSource(),
    filter = audio.createBiquadFilter(),
    gain = audio.createGain()
  filter.frequency.value =
    kind === 'quiet' ? 620 : kind === 'knife' ? 900 : shot ? 4400 : 6100
  gain.gain.value = shot ? 0.74 : 0.29
  source.buffer = b
  source.connect(filter).connect(gain).connect(audio.destination)
  source.start()
}
