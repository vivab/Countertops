// Abstract QASR shop tokens. Prices are round dollars, never account gold or silver.
export const UTILITY_DEFS = [
  { id: 'flash', name: 'Флешка', price: 200, team: 'both' },
  { id: 'he', name: 'HE', price: 300, team: 'both' },
  { id: 'smoke', name: 'Смоук', price: 300, team: 'both' },
  { id: 'molotov', name: 'Молотов', price: 400, team: 't' },
  { id: 'incendiary', name: 'Зажигательная граната', price: 500, team: 'ct' },
  { id: 'fake-flash', name: 'Фейк флеш', price: 50, team: 'both' },
] as const
export type UtilityDef = (typeof UTILITY_DEFS)[number]
export type UtilityId = UtilityDef['id']
const byId = new Map<string, UtilityDef>(UTILITY_DEFS.map((d) => [d.id, d]))
export const utilityById = (id: string): UtilityDef | undefined => byId.get(id)
export const isUtilityId = (id: string): id is UtilityId => byId.has(id)
