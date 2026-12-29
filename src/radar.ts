// The minimap consumes observations, not live hostile positions. Hidden
// records deliberately never have their x/z read. Each contact owns a copy.
export type RadarContact = {
  id: string | number
  team: 0 | 1
  alive: boolean
  visible?: boolean
  x: number
  z: number
}
export type RadarMark = {
  id: string | number
  x: number
  z: number
  kind: 'ally' | 'enemy' | 'last'
}
export class RadarMemory {
  private last = new Map<string | number, { x: number; z: number }>()
  private epoch: string | null = null
  reset() {
    this.last.clear()
    this.epoch = null
  }
  observe(
    round: number,
    team: 0 | 1,
    alive: boolean,
    contacts: readonly RadarContact[],
  ): RadarMark[] {
    const epoch = String(round) + ':' + team
    if (this.epoch !== epoch || !alive) this.last.clear()
    this.epoch = epoch
    const marks: RadarMark[] = [],
      retained = new Set<string | number>()
    for (const c of contacts) {
      if (!c.alive) continue
      if (c.team === team) {
        if (Number.isFinite(c.x) && Number.isFinite(c.z))
          marks.push({ id: c.id, x: c.x, z: c.z, kind: 'ally' })
        continue
      }
      if (!alive) continue
      retained.add(c.id)
      if (c.visible === true && Number.isFinite(c.x) && Number.isFinite(c.z)) {
        const pos = { x: c.x, z: c.z }
        this.last.set(c.id, pos)
        marks.push({ id: c.id, ...pos, kind: 'enemy' })
      } else {
        const pos = this.last.get(c.id)
        if (pos) marks.push({ id: c.id, ...pos, kind: 'last' })
      }
    }
    for (const id of this.last.keys())
      if (!retained.has(id)) this.last.delete(id)
    return marks
  }
}
