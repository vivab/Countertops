import { weaponById } from './weapon-catalog'
import { UTILITY_DEFS } from './utility-catalog'

// Each small, baked render comes from the actual local game prop. Merely
// opening the menu neither loads 3D assets nor creates a WebGL context.
export function armoryIconUrl(id: string): string | undefined {
  if (
    weaponById(id) ||
    UTILITY_DEFS.some((item) => item.id === id) ||
    id === 'objective'
  ) {
    // The M4 art was refreshed in 0.7.3. Give this one replacement a
    // revision suffix so a long-lived mobile tab cannot serve the old icon.
    return import.meta.env.BASE_URL + 'armory-icons/' + id + '.webp' + (id === 'm4' ? '?art=073' : '')
  }
  return undefined
}
