import { QASR_SOLIDS, type QasrPoint, type QasrSolid } from './qasr-layout'

// Only uninterrupted, opaque masonry. Never cull against a fence, a crate,
// a foliage patch or a material-only detail sticking out from the collider.
const buildings = QASR_SOLIDS.filter(
  (s) =>
    (s.kind === 'building' || s.kind === 'wall') &&
    s.h > 2.35 &&
    !s.id.includes('fence') &&
    !s.id.endsWith('-screen'),
)

// Intersect the bundle from the eye to the entire avatar box with a plane
// through the solid. Both the nearest and furthest cross sections must fit.
// A single ray to the head would incorrectly hide a peeking shoulder.
function covers(
  eye: QasrPoint,
  feet: QasrPoint,
  wall: QasrSolid,
  axis: 'x' | 'z',
) {
  const side = axis === 'x' ? 'z' : 'x'
  const halfWidth = (side === 'x' ? wall.w : wall.d) / 2
  const radius = 1.35
  const depth = feet[axis] - eye[axis]
  const gap = wall[axis] - eye[axis]
  if (gap * depth <= 0 || Math.abs(gap) + radius >= Math.abs(depth))
    return false
  const near = gap / (depth - Math.sign(depth) * radius)
  const far = gap / (depth + Math.sign(depth) * radius)
  const dx = feet[side] - eye[side]
  const offset = eye[side] - wall[side]
  const low = feet.y - 0.18 - eye.y
  const high = feet.y + 2.14 - eye.y
  const bottom = wall.y ?? 0
  return (
    Math.abs(offset + near * dx) + near * radius < halfWidth &&
    Math.abs(offset + far * dx) + far * radius < halfWidth &&
    eye.y + Math.min(low * near, low * far) > bottom &&
    eye.y + Math.max(high * near, high * far) < bottom + wall.h
  )
}
export function hiddenByBuilding(
  eye: QasrPoint,
  feet: QasrPoint,
  solids: readonly QasrSolid[] = buildings,
) {
  const dx = feet.x - eye.x,
    dz = feet.z - eye.z
  if (dx * dx + dz * dz < 36) return false
  for (const s of solids) {
    if (
      Math.abs(s.x * 2 - eye.x - feet.x) > s.w + Math.abs(dx) ||
      Math.abs(s.z * 2 - eye.z - feet.z) > s.d + Math.abs(dz)
    )
      continue
    if (covers(eye, feet, s, 'x') || covers(eye, feet, s, 'z')) return true
  }
  return false
}
