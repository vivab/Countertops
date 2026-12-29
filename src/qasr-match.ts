import { qasrFloorAt, qasrLineClear, qasrPointClear } from './qasr-layout'

export type QasrTeam = 0 | 1 // 0 = CT, 1 = T
export type QasrPhase = 'buy' | 'live' | 'planted' | 'round-end' | 'match-end'
export type QasrSite = 'a' | 'b'
export type QasrBuyItem = 'rifle' | 'armor' | 'ammo'
export interface QasrZone {
  id: 'ct' | 't' | 'a' | 'b' | 'mid' | 'west' | 'east'
  label: string
  x: number
  z: number
  radius: number
}
export interface QasrParticipant {
  id: string | number
  team: QasrTeam
  x: number
  z: number
  // Feet-level world Y; omitted by older consumers of the abstract state.
  y?: number
  alive: boolean
  interact: boolean
}
/** A local spectator can only observe living members of their own team. */
export function chooseSpectator<T extends {
  id: string | number
  team: QasrTeam
  alive: boolean
}>(roster: readonly T[], team: QasrTeam, current: string | number | null, advance = false): T | null {
  const allies = roster.filter((p) => p.team === team)
  const index = allies.findIndex((p) => p.id === current)
  if (index >= 0 && allies[index].alive && !advance) return allies[index]
  for (let i = 1; i <= allies.length; i++) {
    const candidate = allies[(index + i) % allies.length]
    if (candidate.alive) return candidate
  }
  return null
}

export interface QasrObjective {
  site: QasrSite
  x: number
  z: number
}
type Intent = { kind: 'plant' | 'defuse'; site: QasrSite }
export interface QasrInteraction extends Intent {
  owner: string | number
  progress: number
}
export const QASR_RULES = {
  buySeconds: 15,
  liveSeconds: 95,
  objectiveSeconds: 35,
  plantSeconds: 2.5,
  defuseSeconds: 4,
  roundEndSeconds: 5,
  winScore: 5,
  startMoney: 1200,
  maxMoney: 5000,
  rewardWin: 700,
  rewardLose: 450,
  interactRadius: 2.1,
} as const
export const QASR_COSTS = { rifle: 1000, armor: 400, ammo: 200 } as const
const side = (t: QasrTeam) => (t === 0 ? 'CT' : 'T')
const sideZone = (t: QasrTeam) => (t === 0 ? 'ct' : 't')
const inside = (p: { x: number; z: number }, zone: { x: number; z: number; radius: number }) =>
  Math.hypot(p.x - zone.x, p.z - zone.z) <= zone.radius

// The marker and bots use the shared walkable floor, not the top of furniture.
const interactionFloor = (p: QasrParticipant): number | null => {
  const floor = qasrFloorAt(p.x, p.z)
  if (p.y !== undefined && (!Number.isFinite(p.y) || Math.abs(p.y - floor) > 0.25)) return null
  return qasrPointClear(p.x, p.z, floor) ? floor : null
}

/**
 * Offline fictional arena rules. The objective, credits and progress are
 * abstract game state only, independent of the scene and physics engine.
 */
export class QasrMatch {
  phase: QasrPhase = 'buy'
  round = 1
  time: number = QASR_RULES.buySeconds
  scores: [number, number] = [0, 0]
  alive: [number, number] = [5, 5]
  money: number = QASR_RULES.startMoney
  ownedRifle = false
  ownedArmor = false
  boughtAmmo = false
  objective: QasrObjective | null = null
  interaction: QasrInteraction | null = null
  winner: QasrTeam | null = null
  message = 'Подготовка раунда'
  constructor(readonly team: QasrTeam, readonly zones: readonly QasrZone[]) {}

  canBuy(player: QasrParticipant) {
    return this.phase === 'buy' && player.alive && player.team === this.team &&
      this.zones.some((z) => z.id === sideZone(this.team) && inside(player, z))
  }
  purchase(item: string, player: QasrParticipant): { ok: boolean; message: string } {
    if (!this.canBuy(player)) return { ok: false, message: 'Покупка только в своей зоне подготовки' }
    if (item !== 'rifle' && item !== 'armor' && item !== 'ammo')
      return { ok: false, message: 'Предмет недоступен' }
    if (item === 'rifle' ? this.ownedRifle : item === 'armor' ? this.ownedArmor : this.boughtAmmo)
      return { ok: false, message: 'Уже приобретено в этом раунде' }
    const cost = QASR_COSTS[item]
    if (this.money < cost) return { ok: false, message: 'Недостаточно кредитов' }
    this.money -= cost
    if (item === 'rifle') this.ownedRifle = true
    if (item === 'armor') this.ownedArmor = true
    if (item === 'ammo') this.boughtAmmo = true
    return { ok: true, message: 'Покупка выполнена' }
  }
  private intent(p: QasrParticipant): Intent | null {
    if (!p.alive) return null
    if (this.phase === 'live' && p.team === 1) {
      const site = this.zones.find((z) => (z.id === 'a' || z.id === 'b') && inside(p, z))
      if (site && (site.id === 'a' || site.id === 'b') && interactionFloor(p) !== null)
        return { kind: 'plant', site: site.id }
    }
    if (this.phase === 'planted' && p.team === 0 && this.objective &&
        inside(p, { ...this.objective, radius: QASR_RULES.interactRadius })) {
      const floor = interactionFloor(p)
      const targetFloor = qasrFloorAt(this.objective.x, this.objective.z)
      if (floor !== null && Math.abs(floor - targetFloor) <= 0.25 &&
          qasrLineClear(
            { x: p.x, y: floor + 0.65, z: p.z },
            { x: this.objective.x, y: targetFloor + 0.4, z: this.objective.z },
          )) return { kind: 'defuse', site: this.objective.site }
    }
    return null
  }
  canInteract(player: QasrParticipant) {
    return this.intent(player) !== null
  }
  cancelInteraction() {
    this.interaction = null
  }
  reset() {
    this.round = 1
    this.scores = [0, 0]
    this.money = QASR_RULES.startMoney
    this.startRound()
  }
  private startRound() {
    this.phase = 'buy'
    this.time = QASR_RULES.buySeconds
    this.alive = [5, 5]
    this.ownedRifle = this.ownedArmor = this.boughtAmmo = false
    this.objective = null
    this.interaction = null
    this.winner = null
    this.message = 'Подготовка раунда'
  }
  private finish(team: QasrTeam, reason: string) {
    this.scores[team]++
    this.winner = team
    this.money = Math.min(QASR_RULES.maxMoney, this.money +
      (team === this.team ? QASR_RULES.rewardWin : QASR_RULES.rewardLose))
    this.interaction = null
    this.objective = null
    const completed = this.scores[team] >= QASR_RULES.winScore
    this.phase = completed ? 'match-end' : 'round-end'
    this.time = completed ? 0 : QASR_RULES.roundEndSeconds
    this.message = (completed ? 'Матч: ' : 'Раунд: ') + side(team) + ' · ' + reason
  }

  /** True when a new round requires scene/actor respawn. Call at fixed step. */
  tick(seconds: number, participants: readonly QasrParticipant[]): boolean {
    const dt = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
    this.alive = [0, 0]
    for (const p of participants) if (p.alive) this.alive[p.team]++
    if (this.phase === 'match-end') return false
    if (this.phase === 'round-end') {
      this.time = Math.max(0, this.time - dt)
      if (this.time > 1e-8) return false
      this.round++
      this.startRound()
      return true
    }
    if (this.phase === 'buy') {
      this.time = Math.max(0, this.time - dt)
      if (this.time <= 1e-8) {
        this.phase = 'live'
        this.time = QASR_RULES.liveSeconds
        this.message = 'Раунд начался'
      }
      return false
    }
    // A placed objective remains active even after its originating team is out.
    if (this.alive[0] === 0 && (this.alive[1] > 0 || this.phase === 'planted')) {
      this.finish(1, 'команда вне игры')
      return false
    }
    if (this.phase === 'live' && this.alive[1] === 0) {
      this.finish(0, 'команда вне игры')
      return false
    }

    const eligible = participants.filter((p) => p.interact && this.intent(p))
    // Preserve the current owner's progress; a different owner or site starts anew.
    const existing = eligible.find((p) => {
      if (!this.interaction || p.id !== this.interaction.owner) return false
      const intent = this.intent(p)!
      return intent.kind === this.interaction.kind && intent.site === this.interaction.site
    })
    const actor = existing ?? eligible.find((p) => p.id === 'player') ?? eligible[0]
    if (!actor) this.interaction = null
    else {
      const intent = this.intent(actor)!
      const duration = intent.kind === 'plant' ? QASR_RULES.plantSeconds : QASR_RULES.defuseSeconds
      const progress = Math.min(1,
        (existing ? this.interaction!.progress : 0) + Math.min(dt, this.time) / duration)
      this.interaction = { ...intent, owner: actor.id, progress }
      if (progress >= 1 - 1e-8) {
        this.interaction = null
        if (intent.kind === 'defuse') this.finish(0, 'устройство остановлено')
        else {
          this.phase = 'planted'
          this.objective = { site: intent.site, x: actor.x, z: actor.z }
          this.time = QASR_RULES.objectiveSeconds
          this.message = 'Устройство активно · ' + intent.site.toUpperCase()
        }
        return false
      }
    }

    this.time = Math.max(0, this.time - dt)
    if (this.time <= 1e-8)
      this.finish(this.phase === 'planted' ? 1 : 0, 'время истекло')
    return false
  }
}
