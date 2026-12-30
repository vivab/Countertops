import type { WeaponCategory } from './weapon-catalog'
import type { UtilityId } from './utility-catalog'

/** In-game UI glyphs only. These icon silhouettes are original and deliberately
 *  schematic; the picker does not need another 3D rendering context. */
export const weaponWheelIcon: Readonly<Record<WeaponCategory, string>> = {
  rifles: 'M2 12h10l4-3h14l2 2h7v3H25l-2 7h-5l1-7h-6l-3 5H6l1-5H2z',
  smgs: 'M6 9h19l4 2h8v3H24l-1 10h-6l2-10h-5l-3 5H7l1-5H4z',
  pistols: 'M10 5h25v8H22l-5 11H9l4-11h-3z',
  snipers:
    'M1 12h13l2-3h10v3h13v3H25l-3 7h-5l1-7h-6l-4 5H4l2-5H1zM15 5h15v3H15z',
  shotguns: 'M2 12h10l5-3h22v4H24l-3 8h-5l2-7h-6l-4 6H4l2-6H2z',
  machineguns: 'M2 10h9l5-3h14l2 3h7v4H26l-1 10H15l-1-10h-4l-3 5H3l2-5H2z',
  knives: 'M2 13h12v-3h2v2h23Q34 20 17 20v2h-3v-4H2z',
}
export const utilityWheelIcon: Readonly<Record<UtilityId, string>> = {
  flash: 'M16 3h8v4h3v17H13V7h3zM20 9l-3 6h3l-2 6 6-8h-3l1-4z',
  he: 'M16 4h8v4q10 3 10 12l-4 5H10l-4-5q0-9 10-12z',
  smoke: 'M12 8h16v16H12zM9 5q0-4 5-4 4 0 4 4 1-3 5-3 5 0 5 3 5 0 5 3z',
  molotov: 'M16 3h8v8l4 5v8H12v-8l4-5zM18 1h4v3h-4z',
  incendiary:
    'M20 2q6 8 4 11 5-3 4-6 7 6 7 12a15 15 0 01-30 0q1-6 7-11-1 5 2 6 4-4 6-12z',
  'fake-flash': 'M16 3h8v4h3v17H13V7h3zM15 11l10 10M25 11L15 21',
}
