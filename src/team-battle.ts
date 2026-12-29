import {
  QasrMatch,
  type QasrParticipant,
  type QasrTeam,
  type QasrZone,
} from './qasr-match'

/** Standalone offline arcade match; all durations are simulation time. */
export const TEAM_BATTLE_RULES = Object.freeze({
  scoreLimit: 30,
  duration: 300,
  respawnSeconds: 3,
})

type Id = QasrParticipant['id']
type Life = {
  team: QasrTeam
  alive: boolean
  // Absolute simulation time or null when alive.
  returnAt: number | null
  requested: boolean
}
const EPS = 1e-8

/**
 * Score each observed elimination exactly once. The scene owns the actors:
 * rules request individual respawns; they never reset the other nine actors.
 * The same stable IDs must be used throughout one battle.
 */
export class TeamBattle extends QasrMatch {
  private elapsed = 0
  private lives = new Map<Id, Life>()
  private ready = new Set<Id>()

  constructor(team: QasrTeam, zones: readonly QasrZone[]) {
    super(team, zones)
    this.reset()
  }

  override reset() {
    this.phase = 'live'
    this.round = 1
    this.time = TEAM_BATTLE_RULES.duration
    this.elapsed = 0
    this.scores = [0, 0]
    this.alive = [5, 5]
    this.money = 0
    this.ownedRifle = this.ownedArmor = this.boughtAmmo = true
    this.objective = this.interaction = null
    this.winner = null
    this.message =
      'Командный бой · до ' + TEAM_BATTLE_RULES.scoreLimit + ' очков'
    this.lives.clear()
    this.ready.clear()
  }

  override canBuy(_player: QasrParticipant) {
    return false
  }
  override canInteract(_player: QasrParticipant) {
    return false
  }
  override purchase(_item: string, _player: QasrParticipant) {
    return { ok: false, message: 'В командном бою всё снаряжение уже доступно' }
  }

  /** Delay until this participant's next respawn; null if alive or match ended. */
  respawnIn(id: Id): number | null {
    if (this.phase !== 'live') return null
    const at = this.lives.get(id)?.returnAt
    return at == null ? null : Math.max(0, at - this.elapsed)
  }

  /** Each ID is delivered only once per life. Call immediately after tick(). */
  takeRespawns(): Id[] {
    const ids = [...this.ready]
    this.ready.clear()
    return ids
  }

  override tick(
    seconds: number,
    participants: readonly QasrParticipant[],
  ): boolean {
    if (this.phase !== 'live') return false
    const dt = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
    this.elapsed += Math.min(dt, this.time)
    this.time = Math.max(0, TEAM_BATTLE_RULES.duration - this.elapsed)
    this.alive[0] = this.alive[1] = 0
    for (const p of participants) {
      if (p.alive) this.alive[p.team]++
      const old = this.lives.get(p.id)
      if (!old || old.team !== p.team) {
        this.ready.delete(p.id)
        this.lives.set(p.id, {
          team: p.team,
          alive: p.alive,
          returnAt: p.alive
            ? null
            : this.elapsed + TEAM_BATTLE_RULES.respawnSeconds,
          requested: false,
        })
      } else if (p.alive) {
        old.alive = true
        old.returnAt = null
        old.requested = false
        this.ready.delete(p.id)
      } else if (old.alive) {
        this.scores[p.team === 0 ? 1 : 0]++
        old.alive = false
        old.returnAt = this.elapsed + TEAM_BATTLE_RULES.respawnSeconds
        old.requested = false
      } else if (
        !old.requested &&
        old.returnAt !== null &&
        old.returnAt <= this.elapsed + EPS
      ) {
        old.requested = true
        this.ready.add(p.id)
      }
    }
    // Resolve the complete simulation step before choosing the winner. Two
    // simultaneous eliminations at the limit must not depend on roster order.
    if (
      Math.max(...this.scores) >= TEAM_BATTLE_RULES.scoreLimit ||
      this.time <= EPS
    ) {
      this.phase = 'match-end'
      this.time = 0
      this.winner =
        this.scores[0] === this.scores[1]
          ? null
          : this.scores[0] > this.scores[1]
            ? 0
            : 1
      this.message =
        this.winner === null
          ? 'Ничья · командный бой завершён'
          : 'Победа ' +
            (this.winner === 0 ? 'CT' : 'T') +
            ' · командный бой завершён'
      this.ready.clear()
    }
    return false
  }
}
