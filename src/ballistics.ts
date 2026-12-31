import type { WeaponDef } from './weapon-catalog'

// Game angles are in radians. Shot impulse, maximum climb, horizontal bias
// and sustained inaccuracy are separate from animation and frame timing.
type Pattern = readonly number[]
const sweep = [
  0, -1, -1, 1, 2, 2, 3, 3, 2, 1, -1, -3, -4, -4, -3, -3, -2, 1, 2, 3, 4, 4, 2,
  2, -1, -2, -3, -3, -2, 1,
]
const zig = [
  1, 0, -1, -2, -3, -2, 1, 3, 4, 3, 2, 1, -2, -3, -3, -2, -1, 1, 2, 3,
]
const drift = [-1, -1, 1, 2, 3, 3, 1, -2, -3, -3, -1, 1, 2, 2, 1, -2, -2, -1]
const pulse = [0, 1, -1, 2, -2, 1, 1, -2, 1, -1]
type Response = readonly [
  lift: number,
  limit: number,
  side: number,
  bloom: number,
  pattern: Pattern,
]
const response: Record<string, Response> = {
  ak47: [0.03, 0.218, 0.006, 0.06, sweep],
  akr12: [0.024, 0.189, -0.005, 0.05, drift],
  galil: [0.02, 0.165, 0.005, 0.055, zig],
  m16: [0.0195, 0.156, 0.0038, 0.044, drift],
  m4: [0.022, 0.172, 0.004, 0.049, zig],
  m4a1: [0.018, 0.15, -0.0036, 0.042, sweep],
  famas: [0.02, 0.168, -0.0047, 0.053, drift],
  m249: [0.026, 0.235, -0.0058, 0.056, zig],
  mac10: [0.017, 0.142, -0.0052, 0.058, zig],
  mp7: [0.013, 0.12, 0.0039, 0.046, drift],
  mp5: [0.014, 0.124, -0.0037, 0.047, sweep],
  ump45: [0.021, 0.162, 0.005, 0.049, drift],
  p90: [0.012, 0.111, -0.0032, 0.05, zig],
  usp: [0.016, 0.09, 0.003, 0.047, pulse],
  p250: [0.019, 0.108, -0.004, 0.056, pulse],
  dualies: [0.015, 0.11, 0.006, 0.069, pulse],
  deagle: [0.048, 0.155, 0.007, 0.071, zig],
  revolver: [0.055, 0.17, -0.007, 0.078, drift],
  awp: [0.068, 0.18, 0.008, 0.07, drift],
  scout: [0.045, 0.12, 0.006, 0.057, zig],
  g3sg1: [0.038, 0.15, -0.006, 0.072, pulse],
  sawedoff: [0.072, 0.186, -0.01, 0.064, zig],
  nova: [0.056, 0.155, 0.007, 0.056, drift],
  xm1014: [0.043, 0.145, 0.007, 0.062, zig],
  spas: [0.062, 0.17, -0.009, 0.06, drift],
}

export function cone(
  gun: WeaponDef,
  heat: number,
  speed: number,
  duck: number,
  grounded: boolean,
) {
  if (gun.mode === 'melee') return 0
  // A slow walk keeps a stable sight picture. SMGs retain more accuracy
  // on the move, while scoped rifles reward stopping before taking a shot.
  const pace = Math.min(1, Math.max(0, speed / gun.speed))
  const moving = Math.max(0, (pace - 0.14) / 0.86)
  const penalty =
    gun.category === 'smgs'
      ? 0.012
      : gun.category === 'pistols'
        ? 0.016
        : gun.category === 'snipers'
          ? 0.037
          : 0.021
  const bloom = heat * (0.12 + 0.2 * heat) * response[gun.id][3]
  return (
    (0.001 + bloom + moving ** 1.55 * penalty) *
      gun.accuracy *
      (1 - 0.36 * duck) +
    (grounded ? 0 : 0.072)
  )
}

export class Recoil {
  pitch = 0
  yaw = 0
  // The camera follows the shot pattern smoothly. The small remainder
  // still affects ray directions even when the reticle stays over a target.
  cameraPitch = 0
  cameraYaw = 0
  reset() {
    this.pitch = this.yaw = this.cameraPitch = this.cameraYaw = 0
  }
  impulse(gun: WeaponDef, n: number, left: boolean, duck: number) {
    if (gun.mode === 'melee') return { pitch: 0, yaw: 0 }
    const [lift, limit, swing, , pattern] = response[gun.id]
    const scale = 1 - 0.21 * duck
    const cap = limit * 0.57
    const climb = n < 2 ? 0.4 : n < 5 ? 0.52 : 0.62
    const pitch =
      scale * climb * lift * Math.max(0.2, 1 - (0.75 * this.pitch) / cap)
    const yaw =
      scale *
      swing *
      (n < 3 ? 0.34 : 0.5) *
      (gun.id === 'dualies' ? (left ? 1 : -1) : pattern[n % pattern.length])
    this.pitch = Math.min(cap, this.pitch + pitch)
    this.yaw = Math.max(-0.059, Math.min(0.059, this.yaw + yaw))
    return { pitch, yaw }
  }
  advance(dt: number, since: number, chain = 0) {
    // Leave the pattern intact between automatic shots. During recovery
    // both the view and ray converge to the player's current input angles.
    const burst = chain <= 3
    const recovery = Math.exp(
      -(burst ? 19 : 12) *
        Math.min(dt, Math.max(0, since - (burst ? 0.12 : 0.145))),
    )
    this.pitch *= recovery
    this.yaw *= recovery
    const mix = 1 - Math.exp(-34 * dt)
    this.cameraPitch += (this.pitch * 0.84 - this.cameraPitch) * mix
    this.cameraYaw += (this.yaw * 0.76 - this.cameraYaw) * mix
  }
}

// A shot samples aim error once. Each pellet then takes a different sector
// of the shell's cone, so a whole blast can't collapse onto one point.
export function spreadRays(
  error: number,
  pellets: number,
  scatter: number,
  emit: (x: number, y: number) => void,
  random = Math.random,
) {
  const phase = random() * Math.PI * 2,
    r = random() * error
  const x = r * Math.cos(phase),
    y = r * Math.sin(phase)
  emit(x, y)
  if (pellets === 1) return
  const arc = (Math.PI * 2) / (pellets - 1),
    start = random() * Math.PI * 2
  for (let i = 0; i < pellets - 1; i++) {
    const a = start + arc * (i + (random() - 0.5) * 0.51)
    const radius = scatter * (0.48 + 0.52 * random())
    emit(x + Math.cos(a) * radius, y + Math.sin(a) * radius)
  }
}

// A shot records the offset *before* adding its own impulse. The camera may
// follow it with damping or a different FOV without changing hit registration.
type ShotPattern = {
  pitchOffset: number
  yawOffset: number
  pellets: number
  pelletSpread: number
}

// Transform view-plane samples into unit rays (camera order YXZ, no roll).
// This path also runs in headless Rapier, with no renderer or DOM.
export function shotRays(
  shot: ShotPattern,
  inputPitch: number,
  inputYaw: number,
  error: number,
  emit: (x: number, y: number, z: number) => void,
  random = Math.random,
) {
  const pitch = Math.max(-1.5, Math.min(1.5, inputPitch + shot.pitchOffset))
  const yaw = inputYaw + shot.yawOffset
  const sp = Math.sin(pitch),
    cp = Math.cos(pitch),
    sy = Math.sin(yaw),
    cy = Math.cos(yaw)
  spreadRays(
    error,
    shot.pellets,
    shot.pelletSpread,
    (x, y) => {
      const z = y * sp - cp
      const scale = 1 / Math.sqrt(1 + x * x + y * y)
      emit(
        (x * cy + z * sy) * scale,
        (y * cp + sp) * scale,
        (z * cy - x * sy) * scale,
      )
    },
    random,
  )
}
