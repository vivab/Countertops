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
    // Every catalogue preview was regenerated from original game art for 0.10.0.
    // A long-lived mobile tab must not reuse the former imported silhouettes.
    return import.meta.env.BASE_URL + 'armory-icons/' + id + '.webp?art=0100'
  }
  return undefined
}
