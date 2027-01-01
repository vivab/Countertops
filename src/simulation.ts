import { cone, Recoil } from './ballistics'
import R from '@dimforge/rapier3d-compat'
import {
  DEFAULT_LOADOUT,
  weaponAllowed,
  weaponById,
  weaponForTeamKnife,
  type WeaponDef,
} from './weapon-catalog'
export const step = 1 / 60
export const clamp = (n: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, n))
// Compatibility: indices 0/1/2 mean primary, sidearm and team knife.
export const guns = DEFAULT_LOADOUT
export class Arsenal {
  slot = 0
  // The slot count never grows: buying a new weapon replaces the occupant
  // of its slot, not the keyboard/mobile bindings for that slot.
  loadout: [WeaponDef, WeaponDef, WeaponDef] = [...DEFAULT_LOADOUT]
  private nextCut = 0
  lastHand: 'left' | 'right' = 'right'
  silencer = true
  cooldown = 0
  heat = 0
  chain = 0
  since = 10
  previousShot = 10
  sinceLeft = 10
  sinceRight = 10
  readonly recoil = new Recoil()
  private clearBurst() {
    this.heat = this.chain = 0
    this.since = this.previousShot = this.sinceLeft = this.sinceRight = 10
    this.recoil.reset()
  }
  mags = guns.map((g) => ({ ammo: g.capacity, reserve: g.reserve }))
  action = 'draw'
  duration = 0.45
  elapsed = 0
  empty = false
  private feedCount = 0
  // One unit of this clock is one hand movement. The total is fixed on
  // reload entry, even as the rounds physically seated change the HUD.
  feedProgress(t = this.progress) {
    return this.feedCount * clamp((t - 0.19) / 0.59)
  }
  // With an odd number of rounds the left magazine holds one extra.
  // Leave a full wrist in its idle pose and never release an empty slide
  // if there is only one round in reserve for the opposite magazine.
  pairProgress(progress: number, left: boolean) {
    const { ammo, reserve } = this.mag
    const total = Math.min(this.gun.capacity, ammo + reserve)
    const replacement = (side: boolean) =>
      Math.floor((total + Number(side)) / 2) >
      Math.floor((ammo + Number(side)) / 2)
    if (!replacement(left)) return 0
    if (!replacement(!left)) return clamp((progress - 0.1) / 0.8)
    return clamp((progress - (left ? 0.35 : 0.02)) / 0.62)
  }
  strike = 0
  get gun() {
    return this.loadout[this.slot]
  }
  get manualCycle() {
    return (
      this.gun.mode === 'bolt' ||
      (this.gun.mode === 'pump' && this.gun.id !== 'sawedoff')
    )
  }
  // A queued reload/inspection starts once the support hand is free.
  get cycleDuration() {
    return this.gun.mode === 'bolt' ? 0.75 : this.manualCycle ? 0.49 : 0
  }
  get adjustingSilencer() {
    return this.action === 'attach' || this.action === 'detach'
  }
  toggleSilencer() {
    if (this.action || this.gun.id !== 'usp') return
    this.start(this.silencer ? 'detach' : 'attach', 1.16)
  }
  get mag() {
    return this.mags[this.slot]
  }
  get progress() {
    return clamp(this.elapsed / this.duration)
  }
  start(action: string, duration: number) {
    this.action = action
    this.feedCount =
      action === 'reload' &&
      this.gun.category === 'shotguns' &&
      this.gun.id !== 'sawedoff'
        ? Math.min(this.mag.reserve, this.gun.capacity - this.mag.ammo)
        : 0
    this.duration = duration
    this.elapsed = 0
  }
  equipWeapon(id: string, team: 0 | 1): boolean {
    const def = weaponById(id)
    if (!def || !weaponAllowed(def, team)) return false
    this.loadout[def.slot] = def
    this.mags[def.slot] = { ammo: def.capacity, reserve: def.reserve }
    this.slot = def.slot
    this.cooldown = 0
    this.clearBurst()
    this.empty = false
    this.lastHand = 'right'
    this.start('draw', 0.39)
    return true
  }
  setTeamKnife(team: 0 | 1) {
    this.loadout[2] = weaponForTeamKnife(team)
  }
  switchTo(i: number) {
    if (!Number.isInteger(i) || i < 0 || i > 2 || i === this.slot) return
    this.slot = i
    this.start('draw', 0.39)
    this.clearBurst()
  }
  reload() {
    if (!this.action && this.mag.reserve && this.mag.ammo < this.gun.capacity) {
      this.empty = !this.mag.ammo
      this.start('reload', this.gun.reload)
    }
  }
  tick(dt: number, cue: (name: string) => void) {
    this.cooldown = Math.max(0, this.cooldown - dt)
    this.previousShot += dt
    if (this.manualCycle && this.since < 0.245 && this.since + dt >= 0.245)
      cue('cycle')
    this.since += dt
    this.sinceLeft += dt
    this.sinceRight += dt
    this.recoil.advance(dt, this.since, this.chain)
    // Keep rapid sidearm taps in the same accuracy burst.
    const delay = Math.min(0.38, Math.max(0.15, this.gun.interval + 0.025))
    const cooling = clamp(this.since - delay, 0, dt)
    this.heat = Math.max(
      0,
      this.heat - (this.chain <= 3 ? 3.8 : 2.45) * cooling,
    )
    if (this.since > 0.46 || (this.heat === 0 && this.since >= 0.25))
      this.chain = 0
    const prev = this.progress
    const usesSupport = this.action === 'reload' || this.action === 'inspect'
    this.elapsed += usesSupport
      ? clamp(this.since - this.cycleDuration, 0, dt)
      : dt
    if (this.duration - this.elapsed < 1e-8) this.elapsed = this.duration
    if (this.action === 'inspect' && this.gun.mode === 'melee') {
      // Only emit sounds on crossing the movement cues. A cancelled
      // inspection leaves no pending timeout or delayed audio.
      if (prev < 0.07 && this.progress >= 0.07) cue('cloth')
      if (prev < 0.487 && this.progress >= 0.487) cue('brush')
      if (prev < 0.735 && this.progress >= 0.735) cue('cloth')
    }
    if (this.adjustingSilencer && prev < 0.5 && this.progress >= 0.5) {
      // The physical hand-off commits the change. Switching weapons before
      // contact cancels it, switching after contact keeps the new state.
      this.silencer = this.action === 'attach'
      cue('silencer')
    }
    if (this.action === 'reload') {
      if (this.gun.id === 'dualies') {
        for (const left of [false, true]) {
          const from = this.pairProgress(prev, left),
            to = this.pairProgress(this.progress, left)
          if (from < 0.12 && to >= 0.12) cue('out')
          if (from < 0.74 && to >= 0.74) cue('in')
          if (this.mag.ammo < (left ? 1 : 2) && from < 0.85 && to >= 0.85)
            cue('bolt')
        }
      } else if (this.feedCount) {
        const inserted = (t: number) => Math.floor(this.feedProgress(t) + 0.25)
        // Catch up all inserts on a slow frame, retaining already seated
        // rounds if the player switches weapons during the animation.
        const n = Math.min(
          inserted(this.progress) - inserted(prev),
          this.mag.reserve,
          this.gun.capacity - this.mag.ammo,
        )
        for (let i = 0; i < n; i++) {
          this.mag.ammo++
          this.mag.reserve--
          cue('in')
        }
        if (this.empty && prev < 0.87 && this.progress >= 0.87) cue('bolt')
      } else {
        if (prev < 0.26 && this.progress >= 0.26) cue('out')
        if (prev < 0.69 && this.progress >= 0.69) cue('in')
        if (this.empty && prev < 0.87 && this.progress >= 0.87) cue('bolt')
      }
      if (!this.feedCount && this.progress >= 1) {
        const n = Math.min(this.mag.reserve, this.gun.capacity - this.mag.ammo)
        this.mag.ammo += n
        this.mag.reserve -= n
      }
    }
    if (this.progress >= 1) this.action = ''
  }
  spread(speed: number, duck: number, ground: boolean) {
    return cone(this.gun, this.heat, speed, duck, ground)
  }
  fire(heavy = false, duck = 0) {
    if (this.action === 'inspect') this.action = ''
    if (this.action || this.cooldown > 1e-6) return
    const blade = this.gun.mode === 'melee'
    // Heavy only modifies the game's alternate knife animation/attack.
    heavy = blade && heavy
    if (!blade && !this.mag.ammo) {
      this.reload()
      return
    }
    if (!blade) {
      this.lastHand =
        this.gun.id === 'dualies' &&
        (this.gun.capacity - this.mag.ammo) % 2 !== 0
          ? 'left'
          : 'right'
      this.mag.ammo--
    }
    this.cooldown = heavy ? 0.85 : this.gun.interval
    const n = this.chain++
    if (this.lastHand === 'left') this.sinceLeft = 0
    else this.sinceRight = 0
    this.previousShot = this.since
    this.since = 0
    this.heat = clamp(this.heat + this.gun.heat)
    if (blade) {
      this.strike = heavy ? 2 : this.nextCut++ % 2
      this.start('slash', this.cooldown)
    }
    return {
      damage: heavy ? 95 : this.gun.damage,
      reach: heavy ? 1.65 : this.gun.reach,
      pellets: this.gun.pellets,
      pelletSpread: this.gun.pelletSpread,
      pitchOffset: this.recoil.pitch,
      yawOffset: this.recoil.yaw,
      ...this.recoil.impulse(this.gun, n, this.lastHand === 'left', duck),
    }
  }
}
export class Player {
  body: R.RigidBody
  capsule: R.Collider
  controller: R.KinematicCharacterController
  vx = 0
  vz = 0
  vy = 0
  duck = 0
  land = 0
  ground = false
  phase = 0
  bob = 0
  landingDip = 0
  hp = 100
  armor = 100
  constructor(public world: R.World) {
    world.timestep = step
    this.body = world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.92, 6),
    )
    this.capsule = world.createCollider(
      R.ColliderDesc.capsule(0.58, 0.32),
      this.body,
    )
    this.controller = world.createCharacterController(0.012)
    this.controller.enableAutostep(0.25, 0.23, false)
    this.controller.enableSnapToGround(0.25)
    this.controller.setSlideEnabled(true)
  }
  get speed() {
    return Math.hypot(this.vx, this.vz)
  }
  move(
    x: number,
    z: number,
    yaw: number,
    speed: number,
    duck: boolean,
    jump: boolean,
    boost = false,
  ) {
    const d = clamp(this.duck + (duck ? 1 : -1) * step * 6),
      p = this.body.translation()
    const dy = (this.duck - d) * 0.26
    if (
      dy <= 0 ||
      !this.world.intersectionWithShape(
        { x: p.x, y: p.y + 0.58 - this.duck * 0.26 + 2 * dy, z: p.z },
        { x: 0, y: 0, z: 0, w: 1 },
        new R.Ball(0.32),
        R.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        this.capsule,
      )
    ) {
      this.duck = d
      p.y += dy
      this.body.setTranslation(p, true)
      this.capsule.setHalfHeight(0.58 - 0.26 * d)
    }
    const scale =
      (speed * (1 - 0.55 * this.duck)) / Math.max(1, Math.hypot(x, z))
    const s = Math.sin(yaw),
      c = Math.cos(yaw),
      braking =
        x * x + z * z < 0.001 ||
        (x * c + z * s) * this.vx + (z * c - x * s) * this.vz < 0,
      k = step * (this.ground ? (braking ? 16 : 13) : 1.65)
    this.vx += ((x * c + z * s) * scale - this.vx) * k
    this.vz += ((z * c - x * s) * scale - this.vz) * k
    // The caller authorizes this arcade boost only on a designated map
    // pad with a living ally. Midair presses never grant another impulse.
    if (jump && this.ground) this.vy = boost ? 6.6 : 4.95
    if (this.ground && this.vy <= 0) this.vy = -0.001
    else this.vy -= 9.81 * step
    this.controller.computeColliderMovement(
      this.capsule,
      { x: this.vx * step, y: this.vy * step, z: this.vz * step },
      R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_SENSORS,
    )
    const m = this.controller.computedMovement()
    this.ground = this.controller.computedGrounded() && this.vy <= 0
    this.land *= 0.86
    if (this.ground) {
      if (this.vy < -2) this.land = Math.min(0.14, -this.vy * 0.015)
      if (this.vy < -8)
        this.hp = Math.max(0, this.hp - Math.round((-this.vy - 8) * 14))
      this.vy = 0
      this.phase += Math.hypot(m.x, m.z) * 2.45
    } else if (this.vy > 0 && m.y < 0.001) this.vy = 0
    // Camera motion follows travel, even when pushing into a wall.
    const pace = this.ground ? Math.min(speed, Math.hypot(m.x, m.z) / step) : 0
    this.bob += (pace - this.bob) * (1 - Math.exp(-step * 11))
    this.landingDip +=
      (this.land - this.landingDip) * (1 - Math.exp(-step * 20))
    this.body.setNextKinematicTranslation({
      x: p.x + m.x,
      y: p.y + m.y,
      z: p.z + m.z,
    })
  }
}
