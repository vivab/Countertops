// Countertops arcade scene objects. No real equipment model or simulation.
import * as T from 'three'
import { makeArenaProp } from './view-skins'
import { isUtilityId, type UtilityId } from './utility-catalog'
export * from './utility-catalog'
export type UtilityPoint = { x: number; y: number; z: number }
export type UtilityOwner = string | number
export interface UtilityTarget {
  id: UtilityOwner
  /** Aim point on the virtual actor (chest/eye height, NOT the feet). */
  position: UtilityPoint
  alive: boolean
  onDamage?: (points: number, owner: UtilityOwner, kind: UtilityId) => void
  onFlash?: (seconds: number) => void
}
export interface UtilityEnvironment {
  lineClear: (a: UtilityPoint, b: UtilityPoint) => boolean
  floorAt: (x: number, z: number) => number
}
type Ordnance = {
  kind: UtilityId
  owner: UtilityOwner
  body: T.Group
  velocity: T.Vector3
  age: number
  grounded: boolean
}
type Field = {
  kind: 'smoke' | 'fire' | 'pulse'
  owner: UtilityOwner
  source: UtilityId
  age: number
  duration: number
  group: T.Group
  material: T.MeshBasicMaterial
  radius: number
  nextPulse: number
}
const CLEAR: UtilityEnvironment = { lineClear: () => true, floorAt: () => 0 }
const finite = (p: UtilityPoint) =>
  Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
const saturate = (n: number) => Math.max(0, Math.min(1, n))
const copy = (v: T.Vector3, p: UtilityPoint) => v.set(p.x, p.y, p.z)
// Numeric query only. The render loop never needs readback, clipping or a depth texture.
function segmentSphere(
  a: UtilityPoint,
  b: UtilityPoint,
  c: UtilityPoint,
  r: number,
) {
  const x = b.x - a.x,
    y = b.y - a.y,
    z = b.z - a.z,
    den = x * x + y * y + z * z
  const t =
    den === 0
      ? 0
      : saturate(((c.x - a.x) * x + (c.y - a.y) * y + (c.z - a.z) * z) / den)
  return (
    (a.x + t * x - c.x) ** 2 +
      (a.y + t * y - c.y) ** 2 +
      (a.z + t * z - c.z) ** 2 <=
    r * r
  )
}
/** Small, bounded scene manager. Caller owns purchases/stock, phase, scoring and teams. */
export class UtilityWorld {
  private objects: Ordnance[] = []
  private fields: Field[] = []
  private retired = false
  private flashRemaining = 0
  private scratch = new T.Vector3()
  private check = new T.Vector3()
  private floorPoint = new T.Vector3()
  private cloudGeometry = new T.IcosahedronGeometry(1, 1)
  private shardGeometry = new T.OctahedronGeometry(1, 0)
  constructor(
    private scene: T.Scene,
    private env: UtilityEnvironment = CLEAR,
  ) {}
  get flashLevel() {
    return 0.63 * saturate(this.flashRemaining / 1.25)
  }
  get hasActive() {
    return (
      this.objects.length > 0 ||
      this.fields.length > 0 ||
      this.flashRemaining > 0
    )
  }
  clearPlayerFlash() {
    this.flashRemaining = 0
  }
  paintFlash(el: HTMLElement | null | undefined) {
    if (!el) return
    const next = this.flashLevel.toFixed(2)
    if (el.style.opacity !== next) el.style.opacity = next
  }
  /** One successful call spawns exactly one item. Return false means DO NOT consume stock. */
  throwItem(
    kind: UtilityId,
    origin: UtilityPoint,
    dir: UtilityPoint,
    owner: UtilityOwner = 'player',
  ): boolean {
    if (
      this.retired ||
      !isUtilityId(kind) ||
      this.objects.length + this.fields.length >= 20 ||
      !finite(origin) ||
      !finite(dir)
    )
      return false
    const v = copy(new T.Vector3(), dir),
      len = v.length()
    if (!Number.isFinite(len) || len < 0.00001) return false
    v.divideScalar(len)
    // Held, dropped and thrown props use the same original game art; shared
    // renderer assets belong to the template cache, never to an individual throw.
    const group = makeArenaProp(kind)
    const start = copy(group.position, origin),
      to = this.scratch.copy(start).addScaledVector(v, 0.32)
    if (this.env.lineClear(start, to)) start.copy(to)
    v.multiplyScalar(10)
    v.y += 2.6
    this.scene.add(group)
    this.objects.push({
      kind,
      owner,
      body: group,
      velocity: v,
      age: 0,
      grounded: false,
    })
    return true
  }
  blocksSight(a: UtilityPoint, b: UtilityPoint): boolean {
    if (!finite(a) || !finite(b)) return false
    for (const f of this.fields)
      if (f.kind === 'smoke') {
        const r = this.smokeRadius(f)
        if (r > 0.18 && segmentSphere(a, b, f.group.position, r)) return true
      }
    return false
  }
  private smokeRadius(f: Field) {
    return (
      f.radius *
      Math.min(1, 0.26 + f.age * 2.7) *
      saturate((f.duration - f.age) / 0.65)
    )
  }
  private addField(
    kind: Field['kind'],
    source: UtilityId,
    owner: UtilityOwner,
    p: UtilityPoint,
  ) {
    const group = new T.Group()
    const smoke = kind === 'smoke',
      fire = kind === 'fire'
    const material = new T.MeshBasicMaterial({
      color: smoke
        ? 0x99a3a5
        : fire
          ? source === 'molotov'
            ? 0xfaaa38
            : 0xfd7b4b
          : source === 'flash'
            ? 0xe6e1ca
            : 0xf7a65a,
      transparent: true,
      opacity: smoke ? 0.92 : 0.78,
      side: T.DoubleSide,
      depthWrite: false,
      fog: true,
      toneMapped: true,
    })
    // Solid, low-poly stylized effect; no bright alternating frames.
    const n = smoke ? 7 : fire ? 9 : 7
    const body = smoke ? this.cloudGeometry : this.shardGeometry
    for (let i = 0; i < n; ++i) {
      const mesh = new T.Mesh(body, material)
      const theta = ((i - 1) * Math.PI * 2) / (n - 1)
      if (smoke) {
        mesh.position.set(
          i ? Math.cos(theta) * 0.33 : 0,
          i ? (i % 2 === 0 ? 0.12 : -0.12) : 0,
          i ? Math.sin(theta) * 0.33 : 0,
        )
        mesh.scale.setScalar(i ? 0.76 : 1)
      } else if (fire) {
        mesh.position.set(
          i ? Math.cos(theta) * 1.13 : 0,
          i ? 0.32 : 0.48,
          i ? Math.sin(theta) * 1.13 : 0,
        )
        mesh.scale.set(0.32, i ? 0.62 : 0.87, 0.32)
      } else {
        mesh.position.set(
          i ? Math.cos(theta) * 0.9 : 0,
          i ? 0.25 : 0.63,
          i ? Math.sin(theta) * 0.9 : 0,
        )
        mesh.scale.setScalar(0.18)
      }
      group.add(mesh)
    }
    copy(group.position, p)
    if (smoke) group.position.y += 0.62
    this.scene.add(group)
    const f: Field = {
      kind,
      owner,
      source,
      group,
      material,
      radius: smoke ? 2.45 : fire ? 2 : 1,
      age: 0,
      duration: smoke ? 7.2 : fire ? 4.8 : 0.42,
      nextPulse: 0,
    }
    this.fields.push(f)
    if (smoke) group.scale.setScalar(this.smokeRadius(f))
    return f
  }
  private visibleFrom(p: UtilityPoint, target: UtilityTarget) {
    return (
      target.alive &&
      finite(target.position) &&
      this.env.lineClear(p, target.position)
    )
  }
  private resolve(o: Ordnance, targets: readonly UtilityTarget[]) {
    const p = o.body.position
    if (o.kind === 'fake-flash') return
    if (o.kind === 'smoke') {
      this.addField('smoke', o.kind, o.owner, p)
      return
    }
    if (o.kind === 'molotov' || o.kind === 'incendiary') {
      this.addField('fire', o.kind, o.owner, p)
      return
    }
    this.addField('pulse', o.kind, o.owner, p)
    const flash = o.kind === 'flash',
      range = flash ? 8 : 4.2
    for (const target of targets) {
      const t = target.position,
        d = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z)
      if (d >= range || !this.visibleFrom(p, target)) continue
      if (flash) {
        if (this.blocksSight(p, t)) continue
        const duration = 0.24 + 1.6 * (1 - d / range)
        if (target.id === 'player')
          this.flashRemaining = Math.max(this.flashRemaining, duration)
        target.onFlash?.(duration)
      } else {
        const points = Math.max(1, Math.round(54 * (1 - d / range)))
        target.onDamage?.(points, o.owner, o.kind)
      }
    }
  }
  private updateObject(o: Ordnance, dt: number) {
    if (o.grounded) return
    const p = o.body.position,
      v = o.velocity,
      to = this.scratch.copy(p).addScaledVector(v, dt)
    v.y -= 12 * dt
    const floor = this.env.floorAt(to.x, to.z) + 0.095
    if (Number.isFinite(floor) && to.y <= floor && v.y <= 0) to.y = floor
    if (this.env.lineClear(p, to)) {
      p.copy(to)
      if (Number.isFinite(floor) && to.y <= floor + 0.001 && v.y <= 0)
        o.grounded = true
    } else {
      // Slide down a wall instead of crossing it; a solid below also supports the token.
      const dy = v.y * dt
      this.check.copy(p)
      this.check.y += dy
      v.x = 0
      v.z = 0
      if (this.env.lineClear(p, this.check)) {
        if (Number.isFinite(floor) && this.check.y <= floor && dy <= 0) {
          this.check.y = floor
          o.grounded = true
        }
        p.copy(this.check)
      } else if (dy <= 0) o.grounded = true
      else v.y = 0
    }
    if (!o.grounded) {
      o.body.rotation.x += dt * 5
      o.body.rotation.z += dt * 3
    } else o.body.rotation.z = 1.48
  }
  private updateFields(dt: number, targets: readonly UtilityTarget[]) {
    for (let i = this.fields.length - 1; i >= 0; i--) {
      const f = this.fields[i]
      f.age += dt
      if (f.age >= f.duration) {
        this.removeField(f)
        this.fields.splice(i, 1)
        continue
      }
      const tail = saturate((f.duration - f.age) / 0.65)
      if (f.kind === 'smoke') {
        f.group.scale.setScalar(this.smokeRadius(f))
        f.group.rotation.y += dt * 0.15
        f.material.opacity = 0.92 * Math.min(1, tail * 3)
      } else if (f.kind === 'fire') {
        f.group.scale.y = 0.94 + 0.09 * Math.sin(f.age * 4)
        f.material.opacity = 0.68 * tail
        if (f.age + 1e-8 >= f.nextPulse) {
          f.nextPulse += 0.6
          const p = this.floorPoint.copy(f.group.position)
          p.y += 0.3
          for (const t of targets) {
            if (
              Math.abs(t.position.y - p.y) > 2.25 ||
              Math.hypot(t.position.x - p.x, t.position.z - p.z) > f.radius ||
              !this.visibleFrom(p, t)
            )
              continue
            t.onDamage?.(7, f.owner, f.source)
          }
        }
      } else {
        f.group.scale.setScalar(1 + f.age * 3.2)
        f.material.opacity = 0.8 * saturate(1 - f.age / f.duration)
      }
    }
  }
  tick(seconds: number, targets: readonly UtilityTarget[] = []) {
    if (
      this.retired ||
      !this.hasActive ||
      !Number.isFinite(seconds) ||
      seconds <= 0
    )
      return
    // Simulation uses fixed game steps; substep longer caller frames to prevent wall skips.
    let remaining = Math.min(0.25, seconds)
    while (remaining > 1e-7) {
      const dt = Math.min(1 / 40, remaining)
      remaining -= dt
      this.flashRemaining = Math.max(0, this.flashRemaining - dt)
      for (let i = this.objects.length - 1; i >= 0; i--) {
        const o = this.objects[i]
        o.age += dt
        this.updateObject(o, dt)
        const expire =
          o.kind === 'fake-flash'
            ? 3.35
            : o.kind === 'molotov' || o.kind === 'incendiary'
              ? o.grounded
                ? 0.16
                : 1.55
              : 1.15
        if (o.age + 1e-8 < expire) continue
        this.resolve(o, targets)
        o.body.removeFromParent()
        this.objects.splice(i, 1)
      }
      this.updateFields(dt, targets)
    }
  }
  private removeField(f: Field) {
    f.group.removeFromParent()
    f.material.dispose()
  }
  clear() {
    for (const o of this.objects) o.body.removeFromParent()
    for (const f of this.fields) this.removeField(f)
    this.fields.length = this.objects.length = 0
    this.flashRemaining = 0
  }
  dispose() {
    if (this.retired) return
    this.clear()
    this.retired = true
    this.cloudGeometry.dispose()
    this.shardGeometry.dispose()
  }
}
