import * as T from 'three'
import { clamp, type Arsenal } from './simulation'

// One damped impulse per shot. The slide moves much faster than the wrist.
export function punch(age: number) {
  if (age >= 0.25) return 0
  const x = age / 0.029
  return x * Math.exp(1 - x)
}
export function slideTravel(age: number) {
  if (age >= 0.095) return 0
  return Math.sin(Math.PI * Math.sqrt(age / 0.095)) ** 2
}
const ramp = (t: number, a: number, b: number) => {
  const u = clamp((t - a) / (b - a))
  return u * u * (3 - 2 * u)
}
export function pairedPart(pivot: T.Object3D) {
  const mag = pivot.getObjectByName('mag')!
  const fresh = mag.clone()
  fresh.visible = false
  pivot.add(fresh)
  return {
    pivot,
    mag,
    fresh,
    focus: 0,
    both: 0,
    home: mag.position.clone(),
    slide: pivot.getObjectByName('bolt')!,
  }
}

// Each pistol has its own wrist pivot. Every action is timed per hand so an
// idle slide, glove and wrist never receive the opposite pistol's impulse.
export function posePair(
  part: ReturnType<typeof pairedPart>,
  palm: T.Object3D,
  w: Arsenal,
  left: boolean,
  time: number,
  settle: number,
) {
  const { pivot, mag, home, slide, fresh } = part
  const t = w.progress,
    s = left ? -1 : 1,
    age = left ? w.sinceLeft : w.sinceRight
  const kick = punch(age)
  const draw =
    w.action === 'draw' ? 1 - ramp(t, left ? 0.14 : 0, left ? 0.99 : 0.81) : 0
  const checking = w.action === 'inspect'
  if (checking) {
    // Let the first wrist move back out before the second comes in.
    // The off hand lowers toward its own side instead of crossing the sight.
    part.focus = left
      ? ramp(t, 0.435, 0.656) - ramp(t, 0.761, 0.988)
      : ramp(t, 0.012, 0.239) - ramp(t, 0.344, 0.565)
    part.both = Math.sin(t * Math.PI) ** 2
  }
  // An interruption blends the last inspect pose out while the individual
  // shot impulse starts immediately. Keep the two palms tied to the pivots.
  const blend = checking ? settle : 1 - settle
  const focus = part.focus * blend,
    both = part.both * blend
  const loading = w.action === 'reload'
  // Tip the magazines out in succession and lower each wrist to belt level
  // for the replacement. The other pistol stays up to frame the motion.
  const u = loading ? w.pairProgress(t, left) : 0
  const cant = ramp(u, 0.02, 0.23) - ramp(u, 0.72, 0.99)
  const dip = ramp(u, 0.27, 0.54) - ramp(u, 0.61, 0.89)
  const snap = ramp(u, 0.81, 0.9) - ramp(u, 0.9, 1)
  const sway = Math.sin(time * 2.35 + (left ? 0.8 : 0))
  pivot.position.set(
    s *
      (14.65 +
        1.24 * both -
        4.25 * focus +
        3.1 * draw -
        1.1 * cant +
        0.47 * kick),
    (left ? -0.65 : 0) +
      0.17 * sway +
      4.18 * focus -
      1.72 * both -
      22 * draw -
      11.14 * dip +
      3.58 * cant +
      0.59 * kick +
      0.64 * snap,
    (left ? 0.86 : 0) +
      0.23 * sway -
      3.84 * focus +
      4.4 * draw +
      3.49 * dip +
      1.2 * kick -
      0.69 * snap,
  )
  pivot.rotation.set(
    0.009 +
      0.048 * kick +
      0.234 * focus +
      0.325 * draw +
      0.255 * cant -
      0.322 * dip +
      0.089 * snap,
    s *
      (0.018 +
        0.604 * focus -
        0.032 * both +
        0.164 * draw +
        0.247 * cant -
        0.013 * kick),
    s *
      (0.014 -
        0.313 * focus -
        0.053 * both +
        0.293 * draw -
        0.348 * cant -
        0.043 * snap -
        0.017 * kick),
    'YXZ',
  )
  const drop = ramp(u, 0.12, 0.43),
    feed = 1 - ramp(u, 0.58, 0.74)
  mag.visible = !loading || u < 0.48
  mag.position.copy(home)
  mag.position.y -= 25 * drop
  mag.position.z += 4 * drop
  mag.rotation.x = drop * 0.22
  mag.rotation.z = -s * drop * 0.38
  fresh.visible = loading && u >= 0.48
  fresh.position.copy(home)
  fresh.position.y -= 18 * feed
  fresh.position.z += 3.2 * feed
  // Last two shots lock their respective slides independently.
  const empty = w.mag.ammo < (left ? 1 : 2)
  slide.position.z = 3 * (empty ? 1 - ramp(u, 0.79, 0.87) : slideTravel(age))
  palm.position.applyQuaternion(pivot.quaternion).add(pivot.position)
  palm.quaternion.premultiply(pivot.quaternion)
}
