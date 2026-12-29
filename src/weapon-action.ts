import type { Arsenal } from './simulation'

// The contextual control is always the same button/key. Inspect only when
// reloading is impossible, or when the desktop inspection shortcut is used.
export function canReload(w: Arsenal) {
  return w.gun.capacity > 0 && w.mag.reserve > 0 && w.mag.ammo < w.gun.capacity
}

export function requestWeaponAction(w: Arsenal, preferReload = true) {
  if (w.action) return
  if (preferReload && canReload(w)) w.reload()
  else w.start('inspect', [2.5, 1.95, 1.58][w.slot])
}
