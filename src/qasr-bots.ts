import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import { Actor } from "./actors";
import type { Kit } from "./models";
import { clamp } from "./simulation";
import {
  QASR_BOOSTS,
  qasrCanBoost,
  QASR_NAV_NODES,
  QASR_NAV_EDGES,
  QASR_SPAWNS,
  QASR_ZONES,
  qasrFloorAt,
  qasrPointClear,
  qasrEdgeClear,
  qasrLineClear,
  type QasrSpawn,
} from "./qasr-layout";

export type QasrTeam = 0 | 1;
export type QasrPoint = { x: number; y: number; z: number };
export type QasrBotGoal = {
  mode?: "match" | "tdm";
  phase: "buy" | "live" | "planted" | "round-end" | "match-end";
  round: number;
  carrierId?: string | number | null;
  droppedBomb?: { x: number; z: number } | null;
  blocksSight?: (from: QasrPoint, to: QasrPoint) => boolean;
  objective: { site: "a" | "b"; x: number; z: number } | null;
};
export type QasrBotPlayer = {
  team: QasrTeam;
  position: QasrPoint;
  alive: boolean;
  wantsBoost?: boolean;
  onTag: (amount: number, bot: QasrBot) => void;
};
type Node = (typeof QASR_NAV_NODES)[number];
const nodes = new Map<string, Node>(
  QASR_NAV_NODES.map((n) => [n.id, n] as const),
);
// Small static central-place choices; neither route searches nor sorting run at display FPS.
const nearby = new Map(
  QASR_ZONES.map(
    (zone) =>
      [
        zone.id,
        [...QASR_NAV_NODES]
          .sort(
            (a, b) =>
              Math.hypot(a.x - zone.x, a.z - zone.z) -
              Math.hypot(b.x - zone.x, b.z - zone.z),
          )
          .slice(0, 4),
      ] as const,
  ),
);
const movementStyles = [
  { name: "rover", pace: 1.07, dwell: 0.95, turn: 8.5 },
  { name: "steady", pace: 0.97, dwell: 2.1, turn: 6.8 },
  { name: "observer", pace: 0.9, dwell: 3.1, turn: 5.7 },
] as const;
const links = new Map<string, string[]>();
for (const n of QASR_NAV_NODES) links.set(n.id, []);
for (const [a, b] of QASR_NAV_EDGES) {
  links.get(a)?.push(b);
  links.get(b)?.push(a);
}
const sidesteps = [0, 0.42, -0.42, 0.88, -0.88, 1.25, -1.25] as const;
const footClear = (x: number, z: number, y: number) =>
  qasrPointClear(x, z, y, 0.105, 0.35);
const dist = (a: QasrPoint, b: QasrPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const hash = (s: string) => {
  let n = 2166136261;
  for (let i = 0; i < s.length; i++)
    n = Math.imul(n ^ s.charCodeAt(i), 16777619);
  return (n >>> 0) / 4294967296;
};
function nearestReachable(p: QasrPoint) {
  const close = [...QASR_NAV_NODES].sort((a, b) => dist(a, p) - dist(b, p));
  for (const n of close.slice(0, 12)) if (qasrEdgeClear(p, n)) return n;
  return undefined;
}
// Weighted game waypoint routing; edge variation spreads the virtual agents.
export function findQasrPath(
  from: QasrPoint,
  to: QasrPoint,
  variant = 0,
  // Briefly reserved junctions cost extra, never make a valid route inaccessible.
  traffic?: ReadonlyMap<QasrPoint, number>,
): QasrPoint[] {
  const start = nearestReachable(from);
  const finish = nearestReachable(to);
  if (!start || !finish) return [];
  const open = new Set(nodes.keys()),
    cost = new Map<string, number>([[start.id, 0]]);
  const previous = new Map<string, string>();
  while (open.size) {
    let current: string | undefined,
      best = Infinity;
    for (const id of open) {
      const c = cost.get(id) ?? Infinity;
      if (c < best) {
        best = c;
        current = id;
      }
    }
    if (current === undefined || current === finish.id) break;
    open.delete(current);
    const a = nodes.get(current)!;
    for (const next of links.get(current) ?? []) {
      if (!open.has(next)) continue;
      const b = nodes.get(next)!;
      const edge = current < next ? current + ":" + next : next + ":" + current;
      const candidate =
        best +
        Math.max(0.01, dist(a, b)) * (1 + hash(variant + ":" + edge) * 0.28) +
        (traffic?.get(b) ?? 0);
      if (candidate < (cost.get(next) ?? Infinity)) {
        cost.set(next, candidate);
        previous.set(next, current);
      }
    }
  }
  if (!cost.has(finish.id)) return [];
  const path: QasrPoint[] = [];
  let current: string = finish.id;
  while (true) {
    path.push(nodes.get(current)!);
    if (current === start.id) break;
    const parent = previous.get(current);
    if (!parent) return [];
    current = parent;
  }
  path.reverse();
  if (dist(path[0], from) < 0.25) path.shift();
  if (
    qasrPointClear(to.x, to.z, to.y) &&
    qasrEdgeClear(finish, to) &&
    dist(finish, to) > 0.15
  )
    path.push(to);
  return path;
}

export class QasrBot {
  readonly id: string;
  path: QasrPoint[] = [];
  pathIndex = 0;
  routeKey = "";
  routeClock = 0;
  routeAttempt = 0;
  destinationPoint: QasrPoint | null = null;
  progressWaypoint: QasrPoint | undefined;
  progressDistance = Infinity;
  progressClock = 0;
  yieldClock = 0;
  gait = 0;
  readonly style: (typeof movementStyles)[number];
  lookClock = 0;
  idleClock = 0;
  stop = 0;
  think = 0;
  cooldown = 0;
  tagSerial = 0;
  visualRecoil = 0;
  flashLeft = 0;
  hasKit = false;
  flash(seconds: number) {
    if (!this.alive || !Number.isFinite(seconds) || seconds <= 0) return;
    this.flashLeft = Math.max(this.flashLeft, Math.min(8, seconds));
    this.target = null;
  }
  target: QasrBot | "player" | null = null;
  speed = 0;
  duck = 0;
  phase = 0;
  animation = 0;
  wantsObjective = false;
  boostAssist = false;
  boostReady = false;
  boostPoint: QasrPoint | null = null;
  rested = false;
  detailsVisible = true;
  constructor(
    public actor: Actor,
    public team: QasrTeam,
    public slot: number,
  ) {
    this.id = team + ":" + slot;
    this.style = movementStyles[(slot + team) % movementStyles.length];
  }
  get position() {
    return this.actor.model.position;
  }
  get alive() {
    return this.actor.hp > 0;
  }
  reset(
    round: number,
    s = QASR_SPAWNS[this.team === 0 ? "ct" : "t"][this.slot],
  ) {
    this.actor.x = s.x;
    this.actor.z = s.z;
    this.actor.reset();
    this.position.set(s.x, s.y, s.z);
    this.actor.model.rotation.y = s.yaw + Math.PI;
    this.actor.pose(0);
    this.path = [];
    this.pathIndex = 0;
    this.routeKey = "";
    this.routeClock = 0;
    this.routeAttempt = 0;
    this.destinationPoint = null;
    this.progressClock = this.yieldClock = this.gait = 0;
    this.progressDistance = Infinity;
    this.progressWaypoint = undefined;
    this.lookClock = 0;
    this.idleClock = 0;
    this.stop = 0;
    this.think = 0.05 + this.slot * 0.035;
    this.cooldown = 0.55 + hash(this.id + ":" + round) * 0.55;
    this.tagSerial = 0;
    this.visualRecoil = 0;
    this.actor.resetLocomotion((this.slot % 2) as 0 | 1);
    this.flashLeft = 0;
    this.hasKit = this.team === 0 && this.slot === (round % 4) + 1;
    this.target = null;
    this.speed = 0;
    this.duck = 0;
    this.phase = (this.slot * Math.PI) / 3;
    this.animation = this.slot * 0.21;
    this.wantsObjective = false;
    this.boostAssist = this.boostReady = false;
    this.boostPoint = null;
    this.rested = false;
  }
}

export class QasrBots {
  readonly bots: QasrBot[] = [];
  readonly actors: Actor[] = [];
  private playerTeam: QasrTeam | undefined;
  private round = 1;
  private objectiveOwner: QasrBot | undefined;
  private objectiveKey = "";
  private blocksSight?: QasrBotGoal["blocksSight"];
  private boostOwner: QasrBot | null = null;
  private boostTime = 0;
  private boostGrace = 0;
  private boostCooldown = 0;
  private boostExhausted = false;
  constructor(
    private make: Kit,
    private scene: T.Scene,
    private world: R.World,
  ) {}
  reset(playerTeam: QasrTeam, round = 1) {
    if (this.playerTeam !== playerTeam || this.bots.length !== 9) {
      this.dispose();
      this.playerTeam = playerTeam;
      for (const team of [0, 1] as const) {
        for (let slot = team === playerTeam ? 1 : 0; slot < 5; slot++) {
          const s = QASR_SPAWNS[team === 0 ? "ct" : "t"][slot];
          const actor = new Actor(
            this.make,
            this.scene,
            this.world,
            team === 0,
            s.x,
            s.z,
          );
          actor.enableBodyCollision();
          this.actors.push(actor);
          this.bots.push(new QasrBot(actor, team, slot));
        }
      }
    }
    this.round = round;
    this.objectiveOwner = undefined;
    this.objectiveKey = "";
    this.clearBoost();
    this.boostCooldown = 0;
    this.boostExhausted = false;
    for (const bot of this.bots) bot.reset(round);
  }
  /** Return a clear spot in the team's spawn courtyard, never inside another living avatar. */
  findSpawn(
    team: QasrTeam,
    slot: number,
    playerPosition?: QasrPoint,
  ): QasrSpawn | null {
    const spots = QASR_SPAWNS[team === 0 ? "ct" : "t"];
    const index = Math.max(
      0,
      Math.min(spots.length - 1, Math.trunc(slot) || 0),
    );
    const clear = (s: QasrSpawn) =>
      qasrPointClear(s.x, s.z, s.y, 0.42) &&
      (!playerPosition || dist(s, playerPosition) >= 1.15) &&
      this.bots.every((b) => !b.alive || dist(s, b.position) >= 1.15);
    for (let i = 0; i < spots.length; i++) {
      const s = spots[(index + i) % spots.length];
      if (clear(s)) return { ...s };
    }
    // A small fixed alternate row remains inside the courtyard. Never relax
    // clearance as a fallback: the caller retries later if all spots are busy.
    for (const dir of [-1, 1])
      for (let i = 0; i < spots.length; i++) {
        const s = spots[(index + i) % spots.length],
          z = s.z + dir * 2.15;
        const alt = { ...s, z, y: qasrFloorAt(s.x, z) };
        if (clear(alt) && qasrEdgeClear(s, alt)) return alt;
      }
    return null;
  }
  respawn(id: string | number, playerPosition?: QasrPoint): boolean {
    const bot = this.bots.find((b) => b.id === id);
    if (!bot || bot.alive) return false;
    const spawn = this.findSpawn(bot.team, bot.slot, playerPosition);
    if (!spawn) return false;
    bot.reset(this.round, spawn);
    for (const other of this.bots)
      if (other.target === bot) other.target = null;
    return true;
  }
  dispose() {
    this.clearBoost();
    this.boostCooldown = 0;
    this.boostExhausted = false;
    for (const actor of this.actors) actor.dispose();
    this.bots.length = 0;
    this.actors.length = 0;
    this.playerTeam = undefined;
    this.objectiveOwner = undefined;
    this.objectiveKey = "";
  }
  alive(team: QasrTeam) {
    return this.bots.reduce(
      (n, b) => n + Number(b.team === team && b.alive),
      0,
    );
  }
  private visible(a: QasrPoint, b: QasrPoint) {
    if (dist(a, b) > 16) return false;
    const from = { x: a.x, y: a.y + 1.15, z: a.z },
      to = { x: b.x, y: b.y + 1.15, z: b.z };
    return !this.blocksSight?.(from, to) && qasrLineClear(from, to);
  }
  private chooseTarget(bot: QasrBot, player: QasrBotPlayer) {
    bot.target = null;
    let best = 16;
    for (const other of this.bots) {
      if (!other.alive || other.team === bot.team) continue;
      const d = dist(bot.position, other.position);
      if (d < best && this.visible(bot.position, other.position)) {
        best = d;
        bot.target = other;
      }
    }
    if (
      player.alive &&
      player.team !== bot.team &&
      dist(bot.position, player.position) < best &&
      this.visible(bot.position, player.position)
    )
      bot.target = "player";
  }
  private clearBoost() {
    const helper = this.boostOwner;
    if (helper) {
      helper.boostAssist = helper.boostReady = false;
      helper.boostPoint = null;
      helper.routeKey = "";
      helper.path = [];
      helper.pathIndex = 0;
    }
    this.boostOwner = null;
    this.boostTime = this.boostGrace = 0;
  }
  // An optional platforming interaction: a nearby ally moves beside the
  // marked jump approach or crouches in place for a few seconds. There is
  // never a teleport, and ordinary stairs remain usable without assistance.
  private offerBoost(
    dt: number,
    player: QasrBotPlayer,
    active: boolean,
    critical?: QasrBot,
  ) {
    this.boostCooldown = Math.max(0, this.boostCooldown - dt);
    const p = player.position;
    const pad =
      active && player.alive && Math.abs(p.y - qasrFloorAt(p.x, p.z)) < 0.4
        ? QASR_BOOSTS.find((b) => Math.hypot(p.x - b.x, p.z - b.z) <= b.radius)
        : undefined;
    if (!player.wantsBoost || !pad) this.boostExhausted = false;
    const available = (b: QasrBot) =>
      b.alive &&
      b.team === player.team &&
      b !== critical &&
      !b.target &&
      b.flashLeft <= 0;
    const current = this.boostOwner;
    if (current) {
      this.boostTime -= dt;
      this.boostGrace = player.wantsBoost ? 0.65 : this.boostGrace - dt;
      const valid =
        pad &&
        this.boostTime > 0 &&
        this.boostGrace > 0 &&
        available(current) &&
        current.boostPoint &&
        qasrCanBoost(p, current.boostPoint);
      if (valid) return;
      if (this.boostTime <= 0) this.boostExhausted = true;
      this.clearBoost();
      this.boostCooldown = 1.4;
    }
    if (
      !pad ||
      !player.wantsBoost ||
      this.boostCooldown > 0 ||
      this.boostExhausted
    )
      return;
    // Prefer a clear support point beside/beyond the marked approach, never
    // between the player and the platform landing.
    const dx = pad.landing.x - pad.approach.x,
      dz = pad.landing.z - pad.approach.z;
    const size = Math.hypot(dx, dz);
    const vx = dx / size,
      vz = dz / size;
    const safeSide = (point: QasrPoint) =>
      (point.x - p.x) * vx + (point.z - p.z) * vz <= 0.35;
    const support: QasrPoint[] = [];
    for (const [along, side] of [
      [-0.95, 0],
      [-0.65, 1.1],
      [-0.65, -1.1],
      [0, 1.25],
      [0, -1.25],
    ]) {
      const x = p.x + along * vx - side * vz,
        z = p.z + along * vz + side * vx,
        y = qasrFloorAt(x, z);
      const point = { x, y, z };
      if (
        qasrCanBoost(p, point) &&
        qasrPointClear(x, z, y) &&
        this.bots.every((b) => !b.alive || dist(point, b.position) >= 0.8)
      )
        support.push(point);
    }
    let chosen: QasrBot | null = null,
      target: QasrPoint | null = null,
      best = Infinity;
    for (const bot of this.bots) {
      if (
        !available(bot) ||
        dist(bot.position, p) > 4.8 ||
        Math.abs(bot.position.y - p.y) > 0.42
      )
        continue;
      // An ally already in the right place can help instantly.
      if (qasrCanBoost(p, bot.position) && safeSide(bot.position)) {
        chosen = bot;
        target = { x: bot.position.x, y: bot.position.y, z: bot.position.z };
        break;
      }
      for (const point of support) {
        const d = dist(point, bot.position);
        if (d >= best || d > 4.0 || !qasrEdgeClear(bot.position, point))
          continue;
        // Avoid directing the helper straight through the local avatar.
        const nx = point.x - bot.position.x,
          nz = point.z - bot.position.z;
        const t = clamp(
          ((p.x - bot.position.x) * nx + (p.z - bot.position.z) * nz) /
            (d * d || 1),
        );
        if (
          Math.hypot(
            p.x - bot.position.x - t * nx,
            p.z - bot.position.z - t * nz,
          ) < 0.83
        )
          continue;
        best = d;
        chosen = bot;
        target = point;
      }
    }
    if (!chosen || !target) {
      this.boostCooldown = 0.25;
      return;
    }
    this.boostOwner = chosen;
    this.boostTime = 4.5;
    this.boostGrace = 0.65;
    chosen.boostAssist = true;
    chosen.boostPoint = target;
    chosen.routeKey = "";
    chosen.path = [];
    chosen.pathIndex = 0;
    chosen.yieldClock = 0;
    chosen.progressWaypoint = undefined;
    chosen.progressClock = 0;
    chosen.progressDistance = Infinity;
  }
  private destination(bot: QasrBot, goal: QasrBotGoal) {
    const site = goal.objective?.site ?? (goal.round % 2 ? "a" : "b");
    const choices = ["a", "b", "mid", "west", "east"] as const;
    const id = bot.wantsObjective
      ? site
      : choices[
          (bot.slot + bot.team * 2 + goal.round + bot.stop) % choices.length
        ];
    const zone = QASR_ZONES.find((z) => z.id === id)!;
    const token = bot.wantsObjective
      ? (goal.droppedBomb ?? goal.objective ?? zone)
      : zone;
    const x = token.x,
      z = token.z;
    if (bot.wantsObjective) return { x, y: qasrFloorAt(x, z), z };
    // Distribute non-objective bots across nearby route nodes instead of
    // stacking all participants at one marker.
    const options = nearby.get(id)!;
    const start =
      (bot.slot + bot.team + goal.round + bot.stop) % options.length;
    let choice = options[start],
      best = Infinity;
    for (let i = 0; i < options.length; i++) {
      const node = options[(start + i) % options.length];
      let cost = i * 0.25;
      for (const other of this.bots)
        if (
          other !== bot &&
          other.alive &&
          other.team === bot.team &&
          other.destinationPoint === node
        )
          cost += 2;
      if (cost < best) {
        best = cost;
        choice = node;
      }
    }
    return choice;
  }
  private traffic(bot: QasrBot) {
    const weights = new Map<QasrPoint, number>();
    for (const other of this.bots) {
      if (other === bot || !other.alive || other.team !== bot.team) continue;
      for (let i = 0; i < 2; i++) {
        const node = other.path[other.pathIndex + i];
        if (node) weights.set(node, (weights.get(node) ?? 0) + (i ? 1.5 : 3));
      }
    }
    if (bot.routeAttempt && bot.progressWaypoint)
      weights.set(bot.progressWaypoint, 10);
    return weights;
  }
  private reroute(bot: QasrBot) {
    bot.routeAttempt++;
    if (!bot.wantsObjective && bot.routeAttempt % 2 === 0) bot.stop++;
    bot.path = [];
    bot.pathIndex = 0;
    bot.routeKey = "";
    bot.idleClock = bot.progressClock = 0;
    bot.progressDistance = Infinity;
    bot.yieldClock = 0.15 + hash(bot.id + ":wait:" + bot.routeAttempt) * 0.45;
  }
  private move(
    bot: QasrBot,
    dt: number,
    player: QasrBotPlayer,
    goal: QasrBotGoal,
    active: boolean,
  ) {
    if (!active) {
      bot.target = null;
      bot.speed = 0;
      bot.wantsObjective = false;
      return 0;
    }
    const p = bot.position;
    const boost = bot.boostAssist ? bot.boostPoint : null;
    if (boost && dist(p, boost) < 0.56 && qasrCanBoost(player.position, p)) {
      bot.boostReady = true;
      bot.speed *= Math.exp(-dt * 12);
      this.face(bot, player.position.x - p.x, player.position.z - p.z, dt);
      return 0;
    }
    bot.boostReady = false;
    if (bot.yieldClock > 0) {
      bot.yieldClock -= dt;
      bot.speed *= Math.exp(-dt * 7);
      return 0;
    }
    bot.routeClock -= dt;
    const key =
      goal.phase +
      ":" +
      (goal.droppedBomb
        ? "pickup:" + goal.droppedBomb.x + "," + goal.droppedBomb.z
        : (goal.objective?.site ?? "-")) +
      ":" +
      bot.wantsObjective +
      ":" +
      bot.stop +
      (boost ? ":boost" : "");
    if (bot.routeKey !== key || bot.routeClock <= 0) {
      const dest =
        bot.routeKey === key && bot.destinationPoint
          ? bot.destinationPoint
          : (boost ?? this.destination(bot, goal));
      bot.destinationPoint = dest;
      if (
        bot.routeKey !== key ||
        (bot.pathIndex >= bot.path.length && dist(p, dest) > 0.5) ||
        !bot.path.length
      ) {
        bot.path =
          boost && qasrEdgeClear(p, boost)
            ? [boost]
            : findQasrPath(
                p,
                dest,
                bot.slot +
                  bot.team * 7 +
                  goal.round * 13 +
                  bot.stop +
                  bot.routeAttempt * 37,
                this.traffic(bot),
              );
        bot.pathIndex = 0;
      }
      bot.routeKey = key;
      bot.routeClock = 1.1 + hash(bot.id) * 0.4;
    }
    bot.lookClock = Math.max(0, bot.lookClock - dt);
    while (bot.pathIndex < bot.path.length) {
      const current = bot.path[bot.pathIndex];
      const next = bot.path[bot.pathIndex + 1];
      const d = dist(p, current);
      if (d < (next ? 0.3 : 0.55)) {
        bot.pathIndex++;
        continue;
      }
      if (next && d < 1.65 && bot.lookClock <= 0) {
        bot.lookClock = 0.12;
        if (qasrEdgeClear(p, next)) {
          bot.pathIndex++;
          continue;
        }
      }
      break;
    }
    const waypoint = bot.path[bot.pathIndex];
    if (!waypoint) {
      bot.idleClock += dt;
      if (
        !bot.wantsObjective &&
        bot.idleClock > bot.style.dwell + hash(bot.id + ":" + bot.stop) * 0.6
      ) {
        bot.idleClock = 0;
        bot.stop++;
        bot.routeKey = "";
      }
      bot.speed *= Math.exp(-dt * 8);
      return 0;
    }
    let dx = waypoint.x - p.x,
      dz = waypoint.z - p.z;
    const length = Math.hypot(dx, dz);
    if (length < 1e-8) return 0;
    // A bot can wiggle in place without ever being completely stationary.
    // Track forward progress to the current waypoint, not just movement speed.
    if (
      bot.progressWaypoint !== waypoint ||
      length < bot.progressDistance - 0.16
    ) {
      bot.progressWaypoint = waypoint;
      bot.progressDistance = length;
      bot.progressClock = 0;
    } else bot.progressClock += dt;
    if (bot.progressClock > 1.65 + bot.style.dwell * 0.18) {
      this.reroute(bot);
      return 0;
    }
    dx /= length;
    dz /= length;
    // Soft local spacing; the hard check below prevents overlap with walls,
    // other virtual participants, or the player's avatar.
    let ax = 0,
      az = 0;
    const separate = (q: QasrPoint) => {
      if (Math.abs(q.y - p.y) > 0.85) return;
      const x = p.x - q.x,
        z = p.z - q.z,
        d = Math.hypot(x, z);
      if (d > 1e-5 && d < 1.15) {
        const f = (1.15 - d) / d;
        ax += x * f;
        az += z * f;
      }
    };
    for (const other of this.bots)
      if (other !== bot && other.alive) separate(other.position);
    if (player.alive) separate(player.position);
    const heading = Math.atan2(dx + ax * 0.7, dz + az * 0.7);
    const pace =
      (bot.boostAssist
        ? 2.2
        : bot.wantsObjective
          ? 2.8
          : bot.target
            ? 1.25
            : 2.5) * bot.style.pace;
    bot.speed += (pace - bot.speed) * (1 - Math.exp(-dt * 5));
    const travel = Math.min(length, bot.speed * dt);
    const spaced = (
      x: number,
      y: number,
      z: number,
      q: QasrPoint,
      radius = 0.67,
    ) => {
      if (Math.abs(y - q.y) > 0.85) return true;
      const d = Math.hypot(x - q.x, z - q.z);
      return d >= radius || d > dist(p, q) + 1e-5;
    };
    const side = bot.slot % 2 ? 1 : -1;
    let moved = 0,
      movedX = 0,
      movedZ = 0;
    for (const turn of sidesteps) {
      const offset = side * turn;
      const x = p.x + Math.sin(heading + offset) * travel,
        z = p.z + Math.cos(heading + offset) * travel;
      const y = qasrFloorAt(x, z);
      if (Math.abs(y - p.y) > 0.26 || !qasrPointClear(x, z, y, 0.36)) continue;
      if (player.alive && !spaced(x, y, z, player.position, 0.76)) continue;
      if (
        this.bots.some(
          (other) =>
            other !== bot && other.alive && !spaced(x, y, z, other.position),
        )
      )
        continue;
      movedX = x - p.x;
      movedZ = z - p.z;
      p.set(x, y, z);
      moved = travel;
      break;
    }
    if (moved < 1e-5) {
      bot.idleClock += dt;
      // If blocked temporarily by a teammate, wait and then choose a
      // different graph variant instead of clipping through a wall.
      if (bot.idleClock > 1.6) this.reroute(bot);
      bot.speed *= Math.exp(-dt * 6);
    } else bot.idleClock = 0;
    if (moved > 0) this.face(bot, movedX, movedZ, dt);
    return moved;
  }
  private face(bot: QasrBot, x: number, z: number, dt: number) {
    if (x * x + z * z < 1e-8) return;
    const angle = Math.atan2(x, z);
    const delta = Math.atan2(
      Math.sin(angle - bot.actor.model.rotation.y),
      Math.cos(angle - bot.actor.model.rotation.y),
    );
    const turn = delta * (1 - Math.exp(-dt * bot.style.turn));
    bot.actor.model.rotation.y += clamp(turn, -6.8 * dt, 6.8 * dt);
  }
  // Virtual game tags: an abstract line-of-sight/cooldown rule, not ballistics.
  private tag(bot: QasrBot, player: QasrBotPlayer, active: boolean) {
    if (!active || bot.flashLeft > 0 || bot.cooldown > 0 || !bot.target) return;
    const target = bot.target;
    if (
      target === "player"
        ? !player.alive || player.team === bot.team
        : !target.alive || target.team === bot.team
    ) {
      bot.target = null;
      return;
    }
    const at = target === "player" ? player.position : target.position;
    if (!this.visible(bot.position, at)) {
      bot.target = null;
      return;
    }
    bot.visualRecoil = 1;
    bot.cooldown = 0.78 + hash(bot.id + ":" + ++bot.tagSerial) * 0.66;
    const amount = 11;
    if (target === "player") player.onTag(amount, bot);
    else {
      const direction = new T.Vector3(
        at.x - bot.position.x,
        0,
        at.z - bot.position.z,
      ).normalize();
      target.actor.damage(target.actor.parts[1], amount, direction);
    }
  }
  update(
    dt: number,
    player: QasrBotPlayer,
    goal: QasrBotGoal,
    eye?: T.Vector3,
    low = false,
  ) {
    dt = clamp(dt, 0, 0.05);
    if (!dt) return;
    const active = goal.phase === "live" || goal.phase === "planted";
    const objectiveTeam = goal.phase === "planted" ? 0 : 1;
    const site = goal.objective?.site ?? (goal.round % 2 ? "a" : "b");
    this.blocksSight = goal.blocksSight;
    const key =
      goal.mode === "tdm" || !active
        ? ""
        : [
            goal.round,
            goal.phase,
            site,
            goal.carrierId ?? "-",
            goal.droppedBomb?.x,
            goal.droppedBomb?.z,
          ].join(":");
    // A bot carrying the token follows its site route. After a drop, one T
    // fetches the actual ground position. The local player may collect it first.
    if (!key) this.objectiveOwner = undefined;
    else if (
      this.objectiveKey !== key ||
      (this.objectiveOwner && !this.objectiveOwner.alive)
    ) {
      this.objectiveOwner = undefined;
      if (
        goal.phase === "live" &&
        goal.carrierId !== undefined &&
        !goal.droppedBomb
      ) {
        this.objectiveOwner = this.bots.find(
          (b) => b.id === goal.carrierId && b.alive && b.team === 1,
        );
      } else {
        const zone =
          goal.droppedBomb ??
          goal.objective ??
          QASR_ZONES.find((z) => z.id === site)!;
        let best = Infinity;
        for (const candidate of this.bots) {
          if (!candidate.alive || candidate.team !== objectiveTeam) continue;
          const d = Math.hypot(
            candidate.position.x - zone.x,
            candidate.position.z - zone.z,
          );
          if (d < best) {
            best = d;
            this.objectiveOwner = candidate;
          }
        }
      }
    }
    this.objectiveKey = key;
    const objective = this.objectiveOwner;
    this.offerBoost(dt, player, active, objective);
    for (const bot of this.bots) {
      bot.wantsObjective = bot === objective;
      if (!bot.alive) {
        const sleeping = bot.actor.parts.every((p) => p.body?.isSleeping());
        if (!bot.rested || !sleeping) bot.actor.follow();
        bot.rested = sleeping;
        continue;
      }
      bot.actor.hurt *= Math.exp(-dt * 8);
      bot.visualRecoil *= Math.exp(-dt * 18);
      bot.cooldown = Math.max(0, bot.cooldown - dt);
      bot.think -= dt;
      bot.flashLeft = Math.max(0, bot.flashLeft - dt);
      if (active && bot.flashLeft <= 0 && bot.think <= 0) {
        this.chooseTarget(bot, player);
        bot.think = 0.24 + hash(bot.id) * 0.15;
      }
      if (bot.boostAssist && bot.target) this.clearBoost();
      const moved = this.move(bot, dt, player, goal, active);
      if (active && bot.target) {
        const target = bot.target;
        const at = target === "player" ? player.position : target.position;
        const alive = target === "player" ? player.alive : target.alive;
        if (alive && moved < 0.025)
          this.face(bot, at.x - bot.position.x, at.z - bot.position.z, dt);
      }
      this.tag(bot, player, active);
      bot.phase += moved * 7;
      bot.animation += dt;
      const gait = clamp(moved / dt / 2.5);
      bot.gait +=
        (gait - bot.gait) * (1 - Math.exp(-dt * (gait > bot.gait ? 10 : 7)));
      bot.duck +=
        ((bot.boostReady
          ? 0.85
          : bot.gait < 0.07 && bot.slot % 3 === 0 && active
            ? 0.32
            : 0) -
          bot.duck) *
        (1 - Math.exp(-dt * 6));
      if (eye) {
        const detail = eye.distanceToSquared(bot.position) < (low ? 85 : 260);
        if (detail !== bot.detailsVisible) {
          for (const mesh of bot.actor.details) mesh.visible = detail;
          bot.detailsVisible = detail;
        }
      }
      bot.actor.locomote(
        bot.animation,
        dt,
        bot.duck,
        !!bot.target,
        bot.visualRecoil,
        qasrFloorAt,
        footClear,
      );
    }
  }
}
