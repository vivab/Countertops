import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { Actor } from './actors'
import type { Kit } from './models'
import { clamp } from './simulation'
import {
  QASR_NAV_NODES,
  QASR_NAV_EDGES,
  QASR_SPAWNS,
  QASR_ZONES,
  qasrFloorAt,
  qasrPointClear,
  qasrEdgeClear,
  qasrLineClear,
} from './qasr-layout'

export type QasrTeam = 0 | 1
export type QasrPoint = { x: number; y: number; z: number }
export type QasrBotGoal = {
  phase: 'buy' | 'live' | 'planted' | 'round-end' | 'match-end'
  round: number
  objective: { site: 'a' | 'b'; x: number; z: number } | null
}
export type QasrBotPlayer = {
  team: QasrTeam
  position: QasrPoint
  alive: boolean
  onTag: (amount: number, bot: QasrBot) => void
}
type Node = (typeof QASR_NAV_NODES)[number]
const nodes = new Map<string, Node>(
  QASR_NAV_NODES.map((n) => [n.id, n] as const),
)
const links = new Map<string, string[]>()
for (const n of QASR_NAV_NODES) links.set(n.id, [])
for (const [a, b] of QASR_NAV_EDGES) {
  links.get(a)?.push(b)
  links.get(b)?.push(a)
}
const sidesteps = [0, 0.42, -0.42, 0.88, -0.88, 1.25, -1.25] as const
const dist = (a: QasrPoint, b: QasrPoint) =>
  Math.hypot(a.x - b.x, a.z - b.z)
const hash = (s: string) => {
  let n = 2166136261
  for (let i = 0; i < s.length; i++)
    n = Math.imul(n ^ s.charCodeAt(i), 16777619)
  return (n >>> 0) / 4294967296
}
function nearestReachable(p: QasrPoint) {
  const close = [...QASR_NAV_NODES].sort((a, b) => dist(a, p) - dist(b, p))
  for (const n of close.slice(0, 12)) if (qasrEdgeClear(p, n)) return n
  return undefined
}
// Weighted game waypoint routing; edge variation spreads the virtual agents.
export function findQasrPath(
  from: QasrPoint,
  to: QasrPoint,
  variant = 0,
): QasrPoint[] {
  const start = nearestReachable(from)
  const finish = nearestReachable(to)
  if (!start || !finish) return []
  const open = new Set(nodes.keys()),
    cost = new Map<string, number>([[start.id, 0]])
  const previous = new Map<string, string>()
  while (open.size) {
    let current: string | undefined,
      best = Infinity
    for (const id of open) {
      const c = cost.get(id) ?? Infinity
      if (c < best) {
        best = c
        current = id
      }
    }
    if (current === undefined || current === finish.id) break
    open.delete(current)
    const a = nodes.get(current)!
    for (const next of links.get(current) ?? []) {
      if (!open.has(next)) continue
      const b = nodes.get(next)!
      const edge =
        current < next ? current + ':' + next : next + ':' + current
      const candidate =
        best +
        Math.max(0.01, dist(a, b)) *
          (1 + hash(variant + ':' + edge) * 0.28)
      if (candidate < (cost.get(next) ?? Infinity)) {
        cost.set(next, candidate)
        previous.set(next, current)
      }
    }
  }
  if (!cost.has(finish.id)) return []
  const path: QasrPoint[] = []
  let current: string = finish.id
  while (true) {
    path.push(nodes.get(current)!)
    if (current === start.id) break
    const parent = previous.get(current)
    if (!parent) return []
    current = parent
  }
  path.reverse()
  if (dist(path[0], from) < 0.25) path.shift()
  if (
    qasrPointClear(to.x, to.z, to.y) &&
    qasrEdgeClear(finish, to) &&
    dist(finish, to) > 0.15
  )
    path.push(to)
  return path
}

export class QasrBot {
  readonly id: string
  path: QasrPoint[] = []
  pathIndex = 0
  routeKey = ''
  routeClock = 0
  routeAttempt = 0
  lookClock = 0
  idleClock = 0
  stop = 0
  think = 0
  cooldown = 0
  tagSerial = 0
  target: QasrBot | 'player' | null = null
  speed = 0
  duck = 0
  phase = 0
  animation = 0
  wantsObjective = false
  rested = false
  detailsVisible = true
  constructor(
    public actor: Actor,
    public team: QasrTeam,
    public slot: number,
  ) {
    this.id = team + ':' + slot
  }
  get position() {
    return this.actor.model.position
  }
  get alive() {
    return this.actor.hp > 0
  }
  reset(round: number) {
    const s = QASR_SPAWNS[this.team === 0 ? 'ct' : 't'][this.slot]
    this.actor.x = s.x
    this.actor.z = s.z
    this.actor.reset()
    this.position.set(s.x, s.y, s.z)
    this.actor.model.rotation.y = s.yaw + Math.PI
    this.actor.pose(0)
    this.path = []
    this.pathIndex = 0
    this.routeKey = ''
    this.routeClock = 0
    this.routeAttempt = 0
    this.lookClock = 0
    this.idleClock = 0
    this.stop = 0
    this.think = 0.05 + this.slot * 0.035
    this.cooldown = 0.55 + hash(this.id + ':' + round) * 0.55
    this.tagSerial = 0
    this.target = null
    this.speed = 0
    this.duck = 0
    this.phase = (this.slot * Math.PI) / 3
    this.animation = this.slot * 0.21
    this.wantsObjective = false
    this.rested = false
  }
}

export class QasrBots {
  readonly bots: QasrBot[] = []
  readonly actors: Actor[] = []
  private playerTeam: QasrTeam | undefined
  constructor(
    private make: Kit,
    private scene: T.Scene,
    private world: R.World,
  ) {}
  reset(playerTeam: QasrTeam, round = 1) {
    if (this.playerTeam !== playerTeam || this.bots.length !== 9) {
      this.dispose()
      this.playerTeam = playerTeam
      for (const team of [0, 1] as const) {
        for (let slot = team === playerTeam ? 1 : 0; slot < 5; slot++) {
          const s = QASR_SPAWNS[team === 0 ? 'ct' : 't'][slot]
          const actor = new Actor(
            this.make,
            this.scene,
            this.world,
            team === 0,
            s.x,
            s.z,
          )
          actor.enableBodyCollision()
          this.actors.push(actor)
          this.bots.push(new QasrBot(actor, team, slot))
        }
      }
    }
    for (const bot of this.bots) bot.reset(round)
  }
  dispose() {
    for (const actor of this.actors) actor.dispose()
    this.bots.length = 0
    this.actors.length = 0
    this.playerTeam = undefined
  }
  alive(team: QasrTeam) {
    return this.bots.reduce(
      (n, b) => n + Number(b.team === team && b.alive),
      0,
    )
  }
  private visible(a: QasrPoint, b: QasrPoint) {
    return (
      dist(a, b) <= 16 &&
      qasrLineClear(
        { x: a.x, y: a.y + 1.15, z: a.z },
        { x: b.x, y: b.y + 1.15, z: b.z },
      )
    )
  }
  private chooseTarget(bot: QasrBot, player: QasrBotPlayer) {
    bot.target = null
    let best = 16
    for (const other of this.bots) {
      if (!other.alive || other.team === bot.team) continue
      const d = dist(bot.position, other.position)
      if (d < best && this.visible(bot.position, other.position)) {
        best = d
        bot.target = other
      }
    }
    if (
      player.alive &&
      player.team !== bot.team &&
      dist(bot.position, player.position) < best &&
      this.visible(bot.position, player.position)
    )
      bot.target = 'player'
  }
  private destination(bot: QasrBot, goal: QasrBotGoal) {
    const site = goal.objective?.site ?? (goal.round % 2 ? 'a' : 'b')
    const choices = ['a', 'b', 'mid', 'west', 'east'] as const
    const id = bot.wantsObjective
      ? site
      : choices[
          (bot.slot + bot.team * 2 + goal.round + bot.stop) %
            choices.length
        ]
    const zone = QASR_ZONES.find((z) => z.id === id)!
    const x =
      bot.wantsObjective && goal.objective ? goal.objective.x : zone.x
    const z =
      bot.wantsObjective && goal.objective ? goal.objective.z : zone.z
    if (bot.wantsObjective) return { x, y: qasrFloorAt(x, z), z }
    // Distribute non-objective bots across nearby route nodes instead of
    // stacking all participants at one marker.
    const options = [...QASR_NAV_NODES].sort(
      (a, b) =>
        Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z),
    )
    return options[
      (bot.slot + bot.team + goal.round) % Math.min(3, options.length)
    ]
  }
  private move(
    bot: QasrBot,
    dt: number,
    player: QasrBotPlayer,
    goal: QasrBotGoal,
    active: boolean,
  ) {
    if (!active) {
      bot.target = null
      bot.speed = 0
      bot.wantsObjective = false
      return 0
    }
    const p = bot.position
    bot.routeClock -= dt
    const key =
      goal.phase +
      ':' +
      (goal.objective?.site ?? '-') +
      ':' +
      bot.wantsObjective +
      ':' +
      bot.stop
    if (bot.routeKey !== key || bot.routeClock <= 0) {
      const dest = this.destination(bot, goal)
      if (
        bot.routeKey !== key ||
        (bot.pathIndex >= bot.path.length && dist(p, dest) > 0.5) ||
        !bot.path.length
      ) {
        bot.path = findQasrPath(
          p,
          dest,
          bot.slot +
            bot.team * 7 +
            goal.round * 13 +
            bot.stop +
            bot.routeAttempt * 37,
        )
        bot.pathIndex = 0
      }
      bot.routeKey = key
      bot.routeClock = 1.1 + hash(bot.id) * 0.4
    }
    bot.lookClock = Math.max(0, bot.lookClock - dt)
    while (bot.pathIndex < bot.path.length) {
      const current = bot.path[bot.pathIndex]
      const next = bot.path[bot.pathIndex + 1]
      const d = dist(p, current)
      if (d < (next ? 0.3 : 0.55)) {
        bot.pathIndex++
        continue
      }
      if (next && d < 1.65 && bot.lookClock <= 0) {
        bot.lookClock = 0.12
        if (qasrEdgeClear(p, next)) {
          bot.pathIndex++
          continue
        }
      }
      break
    }
    const waypoint = bot.path[bot.pathIndex]
    if (!waypoint) {
      bot.idleClock += dt
      if (!bot.wantsObjective && bot.idleClock > 3.2) {
        bot.idleClock = 0
        bot.stop++
        bot.routeKey = ''
      }
      bot.speed *= Math.exp(-dt * 8)
      return 0
    }
    let dx = waypoint.x - p.x,
      dz = waypoint.z - p.z
    const length = Math.hypot(dx, dz)
    if (length < 1e-8) return 0
    dx /= length
    dz /= length
    // Soft local spacing; the hard check below prevents overlap with walls,
    // other virtual participants, or the player's avatar.
    let ax = 0,
      az = 0
    const separate = (q: QasrPoint) => {
      if (Math.abs(q.y - p.y) > 0.85) return
      const x = p.x - q.x,
        z = p.z - q.z,
        d = Math.hypot(x, z)
      if (d > 1e-5 && d < 1.15) {
        const f = (1.15 - d) / d
        ax += x * f
        az += z * f
      }
    }
    for (const other of this.bots)
      if (other !== bot && other.alive) separate(other.position)
    if (player.alive) separate(player.position)
    const heading = Math.atan2(dx + ax * 0.7, dz + az * 0.7)
    const pace = bot.wantsObjective ? 2.8 : bot.target ? 1.25 : 2.5
    bot.speed += (pace - bot.speed) * (1 - Math.exp(-dt * 5))
    const travel = Math.min(length, bot.speed * dt)
    const spaced = (
      x: number,
      y: number,
      z: number,
      q: QasrPoint,
      radius = 0.67,
    ) => {
      if (Math.abs(y - q.y) > 0.85) return true
      const d = Math.hypot(x - q.x, z - q.z)
      return d >= radius || d > dist(p, q) + 1e-5
    }
    const side = bot.slot % 2 ? 1 : -1
    let moved = 0
    for (const turn of sidesteps) {
      const offset = side * turn
      const x = p.x + Math.sin(heading + offset) * travel,
        z = p.z + Math.cos(heading + offset) * travel
      const y = qasrFloorAt(x, z)
      if (Math.abs(y - p.y) > 0.26 || !qasrPointClear(x, z, y, 0.36))
        continue
      if (player.alive && !spaced(x, y, z, player.position, 0.76)) continue
      if (
        this.bots.some(
          (other) =>
            other !== bot &&
            other.alive &&
            !spaced(x, y, z, other.position),
        )
      )
        continue
      p.set(x, y, z)
      moved = travel
      break
    }
    if (moved < 1e-5) {
      bot.idleClock += dt
      // If blocked temporarily by a teammate, wait and then choose a
      // different graph variant instead of clipping through a wall.
      if (bot.idleClock > 1.8) {
        bot.path = []
        bot.pathIndex = 0
        bot.routeKey = ''
        bot.idleClock = 0
        bot.routeAttempt++
      }
      bot.speed *= Math.exp(-dt * 6)
    } else bot.idleClock = 0
    if (moved > 0) this.face(bot, dx, dz, dt)
    return moved
  }
  private face(bot: QasrBot, x: number, z: number, dt: number) {
    if (x * x + z * z < 1e-8) return
    const angle = Math.atan2(x, z)
    const delta = Math.atan2(
      Math.sin(angle - bot.actor.model.rotation.y),
      Math.cos(angle - bot.actor.model.rotation.y),
    )
    bot.actor.model.rotation.y += delta * (1 - Math.exp(-dt * 9))
  }
  // Virtual game tags: an abstract line-of-sight/cooldown rule, not ballistics.
  private tag(bot: QasrBot, player: QasrBotPlayer, active: boolean) {
    if (!active || bot.cooldown > 0 || !bot.target) return
    const target = bot.target
    if (
      target === 'player'
        ? !player.alive || player.team === bot.team
        : !target.alive || target.team === bot.team
    ) {
      bot.target = null
      return
    }
    const at = target === 'player' ? player.position : target.position
    if (!this.visible(bot.position, at)) {
      bot.target = null
      return
    }
    bot.cooldown = 0.78 + hash(bot.id + ':' + ++bot.tagSerial) * 0.66
    const amount = 11
    if (target === 'player') player.onTag(amount, bot)
    else {
      const direction = new T.Vector3(
        at.x - bot.position.x,
        0,
        at.z - bot.position.z,
      ).normalize()
      target.actor.damage(target.actor.parts[1], amount, direction)
    }
  }
  update(
    dt: number,
    player: QasrBotPlayer,
    goal: QasrBotGoal,
    eye?: T.Vector3,
    low = false,
  ) {
    dt = clamp(dt, 0, 0.05)
    if (!dt) return
    const active = goal.phase === 'live' || goal.phase === 'planted'
    const objectiveTeam = goal.phase === 'planted' ? 0 : 1
    const objective = active
      ? this.bots.find((b) => b.alive && b.team === objectiveTeam)
      : undefined
    for (const bot of this.bots) {
      bot.wantsObjective = bot === objective
      if (!bot.alive) {
        const sleeping = bot.actor.parts.every((p) => p.body?.isSleeping())
        if (!bot.rested || !sleeping) bot.actor.follow()
        bot.rested = sleeping
        continue
      }
      bot.actor.hurt *= Math.exp(-dt * 8)
      bot.cooldown = Math.max(0, bot.cooldown - dt)
      bot.think -= dt
      if (active && bot.think <= 0) {
        this.chooseTarget(bot, player)
        bot.think = 0.24 + hash(bot.id) * 0.15
      }
      const moved = this.move(bot, dt, player, goal, active)
      if (active && bot.target) {
        const target = bot.target
        const at = target === 'player' ? player.position : target.position
        const alive = target === 'player' ? player.alive : target.alive
        if (alive && moved < 0.025)
          this.face(bot, at.x - bot.position.x, at.z - bot.position.z, dt)
      }
      this.tag(bot, player, active)
      bot.phase += moved * 7
      bot.animation += dt
      const gait = clamp(moved / dt / 2.5)
      bot.duck +=
        ((!moved && bot.slot % 3 === 0 && active ? 0.32 : 0) - bot.duck) *
        (1 - Math.exp(-dt * 6))
      if (eye) {
        const detail =
          eye.distanceToSquared(bot.position) < (low ? 85 : 260)
        if (detail !== bot.detailsVisible) {
          for (const mesh of bot.actor.details) mesh.visible = detail
          bot.detailsVisible = detail
        }
      }
      bot.actor.pose(bot.animation, gait, bot.phase, bot.duck, 0)
    }
  }
}
