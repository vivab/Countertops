// QASR arcade balance, not a reconstruction of real equipment. Prices are
// round dollars (never profile currency). Stable IDs are shared by purchase,
// first-person art, HUD and the three-slot loadout.
export type WeaponSlot = 0 | 1 | 2
export type WeaponTeam = 'ct' | 't' | 'both'
export type WeaponCategory =
  | 'pistols'
  | 'smgs'
  | 'rifles'
  | 'snipers'
  | 'shotguns'
  | 'machineguns'
  | 'knives'
export type TriggerMode = 'semi' | 'auto' | 'bolt' | 'pump' | 'melee'
export type WeaponDef = Readonly<{
  id: string
  visual: string
  name: string
  category: WeaponCategory
  team: WeaponTeam
  slot: WeaponSlot
  price: number
  mode: TriggerMode
  scoped: boolean
  speed: number
  capacity: number
  reserve: number
  damage: number
  reload: number
  interval: number
  pellets: number
  pelletSpread: number
  reach: number
  heat: number
  accuracy: number
  inspect: number
}>
export const WEAPON_CATEGORY_LABELS: Readonly<Record<WeaponCategory, string>> =
  Object.freeze({
    pistols: 'Пистолеты',
    smgs: 'Пистолеты-пулемёты',
    rifles: 'Автоматы',
    snipers: 'Снайперские винтовки',
    shotguns: 'Дробовики',
    machineguns: 'Пулемёты',
    knives: 'Ножи',
  })
type Balance = Pick<
  WeaponDef,
  | 'mode'
  | 'speed'
  | 'capacity'
  | 'reserve'
  | 'damage'
  | 'reload'
  | 'interval'
  | 'pellets'
  | 'pelletSpread'
  | 'scoped'
  | 'reach'
  | 'heat'
  | 'accuracy'
  | 'inspect'
>
const rifle: Balance = {
  mode: 'auto',
  speed: 5,
  capacity: 30,
  reserve: 90,
  damage: 36,
  reload: 2.5,
  interval: 0.1,
  pellets: 1,
  pelletSpread: 0,
  scoped: false,
  reach: 100,
  heat: 0.14,
  accuracy: 1,
  inspect: 2.5,
}
const pistol: Balance = {
  ...rifle,
  mode: 'semi',
  speed: 5.7,
  capacity: 12,
  reserve: 24,
  damage: 34,
  reload: 1.75,
  interval: 0.25,
  heat: 0.11,
  inspect: 1.95,
}
const shotgun: Balance = {
  ...rifle,
  mode: 'pump',
  speed: 4.85,
  capacity: 6,
  reserve: 24,
  damage: 13,
  reload: 2.1,
  interval: 0.79,
  pellets: 6,
  pelletSpread: 0.043,
  reach: 35,
  heat: 0.15,
  accuracy: 1.3,
  inspect: 2,
}
const smg: Balance = {
  ...rifle,
  speed: 5.35,
  capacity: 26,
  reserve: 78,
  damage: 23,
  reload: 1.9,
  interval: 0.085,
  heat: 0.095,
  accuracy: 1.3,
  inspect: 2.12,
}
const sniper: Balance = {
  ...rifle,
  mode: 'bolt',
  scoped: true,
  speed: 4.2,
  capacity: 5,
  reserve: 15,
  damage: 99,
  reload: 2.7,
  interval: 1.1,
  reach: 130,
  heat: 0.25,
  accuracy: 0.65,
  inspect: 2.5,
}
const knife: Balance = {
  ...rifle,
  mode: 'melee',
  speed: 6,
  capacity: 0,
  reserve: 0,
  damage: 45,
  reload: 0,
  interval: 0.39,
  reach: 2,
  pellets: 1,
  heat: 0,
  inspect: 2.78,
}
const bases: Record<WeaponCategory, Balance> = {
  rifles: rifle,
  pistols: pistol,
  knives: knife,
  smgs: smg,
  shotguns: shotgun,
  snipers: sniper,
  machineguns: {
    ...rifle,
    speed: 4.05,
    capacity: 64,
    reserve: 128,
    damage: 30,
    reload: 3.85,
    interval: 0.105,
    heat: 0.115,
    accuracy: 1.5,
    inspect: 2.8,
  },
}
function item(
  id: string,
  name: string,
  category: WeaponCategory,
  team: WeaponTeam,
  price: number,
  changes: Partial<Balance> = {},
): WeaponDef {
  const slot = category === 'knives' ? 2 : category === 'pistols' ? 1 : 0
  return Object.freeze({
    ...bases[category],
    ...changes,
    id,
    visual: id,
    name,
    category,
    slot,
    team,
    price,
  })
}
export const WEAPONS: readonly WeaponDef[] = Object.freeze([
  // Initial legacy references 0, 1, 2 retained; all new code uses stable IDs.
  item('ak47', 'АК-47', 'rifles', 't', 1000),
  item('usp', 'USP', 'pistols', 'both', 180, { mode: 'auto' }),
  item('knife-ct', 'Нож спецназа', 'knives', 'ct', 0),
  item('knife-t', 'Нож террористов', 'knives', 't', 0),
  item('deagle', 'Desert Eagle', 'pistols', 'both', 650, {
    capacity: 7,
    reserve: 28,
    damage: 54,
    interval: 0.38,
    heat: 0.22,
    reload: 2.02,
  }),
  item('p250', 'P250', 'pistols', 'both', 300, {
    capacity: 14,
    reserve: 42,
    damage: 31,
    interval: 0.2,
    reload: 1.48,
  }),
  item('dualies', 'Двойные пистолеты', 'pistols', 'both', 450, {
    mode: 'auto',
    capacity: 24,
    reserve: 48,
    damage: 25,
    interval: 0.14,
    heat: 0.085,
    reload: 2.33,
    inspect: 2.4,
  }),
  item('revolver', 'Револьвер', 'pistols', 'both', 720, {
    capacity: 6,
    reserve: 24,
    damage: 61,
    interval: 0.53,
    heat: 0.25,
    reload: 2.42,
  }),
  item('famas', 'FAMAS', 'rifles', 'ct', 1000, {
    capacity: 24,
    reserve: 72,
    damage: 29,
    interval: 0.092,
    reload: 2.14,
  }),
  item('m4', 'M4', 'rifles', 'ct', 1800, {
    damage: 32,
    interval: 0.095,
    reload: 2.22,
    accuracy: 0.85,
  }),
  item('m4a1', 'M4A1', 'rifles', 'ct', 2050, {
    damage: 33,
    capacity: 25,
    reserve: 75,
    interval: 0.105,
    reload: 2.05,
    heat: 0.095,
    accuracy: 0.72,
  }),
  item('m16', 'M16', 'rifles', 'ct', 2250, {
    scoped: true,
    damage: 34,
    interval: 0.098,
    reload: 2.37,
    speed: 4.85,
    accuracy: 0.78,
    heat: 0.11,
    inspect: 2.6,
  }),
  item('akr12', 'AKR-12', 'rifles', 't', 2250, {
    scoped: true,
    damage: 35,
    capacity: 28,
    reserve: 84,
    interval: 0.092,
    accuracy: 0.85,
  }),
  item('galil', 'Galil', 'rifles', 't', 900, {
    damage: 26,
    capacity: 32,
    reserve: 64,
    interval: 0.11,
    reload: 2.14,
  }),
  item('awp', 'AWP', 'snipers', 'both', 3700, { damage: 110, interval: 1.28 }),
  item('scout', 'Scout', 'snipers', 'both', 1250, {
    damage: 66,
    speed: 5.2,
    capacity: 8,
    reserve: 24,
    interval: 0.9,
    reload: 2.18,
  }),
  item('g3sg1', 'G3SG1', 'snipers', 'both', 3450, {
    mode: 'auto',
    damage: 49,
    capacity: 14,
    reserve: 42,
    interval: 0.32,
    heat: 0.15,
  }),
  item('sawedoff', 'Обрез', 'shotguns', 'both', 500, {
    capacity: 2,
    reserve: 18,
    damage: 12,
    pellets: 5,
    pelletSpread: 0.057,
    reach: 24,
    speed: 5.3,
    reload: 1.65,
  }),
  item('nova', 'Nova', 'shotguns', 'both', 850, {
    damage: 14,
    interval: 0.76,
    pelletSpread: 0.039,
  }),
  item('xm1014', 'XM1014', 'shotguns', 'both', 1450, {
    mode: 'semi',
    damage: 12,
    capacity: 8,
    reserve: 24,
    interval: 0.43,
    reload: 2.45,
  }),
  item('spas', 'SPAS', 'shotguns', 'both', 1950, {
    damage: 15,
    pellets: 7,
    capacity: 7,
    reserve: 28,
    interval: 0.7,
    reload: 2.62,
  }),
  item('m249', 'M249', 'machineguns', 'both', 3200),
  item('mp5', 'MP5', 'smgs', 'both', 850, {
    damage: 24,
    interval: 0.09,
    accuracy: 1.05,
  }),
  item('mp7', 'MP7', 'smgs', 'both', 1050, {
    damage: 24,
    capacity: 28,
    reserve: 84,
    interval: 0.081,
    heat: 0.085,
  }),
  item('p90', 'P90', 'smgs', 'both', 1450, {
    damage: 22,
    capacity: 42,
    reserve: 84,
    interval: 0.08,
    reload: 2.35,
  }),
  item('mac10', 'MAC-10', 'smgs', 't', 650, {
    damage: 20,
    capacity: 28,
    reserve: 84,
    interval: 0.078,
    heat: 0.12,
    speed: 5.5,
  }),
  item('ump45', 'UMP-45', 'smgs', 'both', 750, {
    damage: 28,
    capacity: 22,
    reserve: 66,
    interval: 0.12,
    reload: 1.8,
  }),
])
const byId = new Map(WEAPONS.map((g) => [g.id, g]))
export const weaponById = (id: string): WeaponDef | undefined => byId.get(id)
export function weaponAllowed(def: WeaponDef, team: 0 | 1): boolean {
  return def.team === 'both' || def.team === (team === 0 ? 'ct' : 't')
}
export const weaponForTeamKnife = (team: 0 | 1): WeaponDef =>
  byId.get(team === 0 ? 'knife-ct' : 'knife-t')!
export const DEFAULT_LOADOUT: readonly [WeaponDef, WeaponDef, WeaponDef] =
  Object.freeze([WEAPONS[0], WEAPONS[1], WEAPONS[2]])
