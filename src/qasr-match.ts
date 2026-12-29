import {
  QASR_NAV_NODES,
  qasrFloorAt,
  qasrLineClear,
  qasrPointClear,
} from "./qasr-layout";

import {
  weaponAllowed,
  weaponById,
  weaponForTeamKnife,
} from "./weapon-catalog";
import { matchItemById } from "./match-items";
import { isUtilityId } from "./utility-catalog";

export type QasrTeam = 0 | 1; // 0 = CT, 1 = T
export type QasrPhase = "buy" | "live" | "planted" | "round-end" | "match-end";
export type QasrSite = "a" | "b";
export type QasrBuyItem = string;
export interface QasrZone {
  id: "ct" | "t" | "a" | "b" | "mid" | "west" | "east";
  label: string;
  x: number;
  z: number;
  radius: number;
}
export interface QasrParticipant {
  id: string | number;
  team: QasrTeam;
  x: number;
  z: number;
  // Feet-level world Y; omitted by older consumers of the abstract state.
  y?: number;
  alive: boolean;
  interact: boolean;
  hasKit?: boolean;
}
/** A local spectator can only observe living members of their own team. */
export function chooseSpectator<
  T extends {
    id: string | number;
    team: QasrTeam;
    alive: boolean;
  },
>(
  roster: readonly T[],
  team: QasrTeam,
  current: string | number | null,
  advance = false,
): T | null {
  const allies = roster.filter((p) => p.team === team);
  const index = allies.findIndex((p) => p.id === current);
  if (index >= 0 && allies[index].alive && !advance) return allies[index];
  for (let i = 1; i <= allies.length; i++) {
    const candidate = allies[(index + i) % allies.length];
    if (candidate.alive) return candidate;
  }
  return null;
}

export interface QasrObjective {
  site: QasrSite;
  x: number;
  z: number;
}
type Intent = { kind: "plant" | "defuse"; site: QasrSite };
export interface QasrInteraction extends Intent {
  owner: string | number;
  progress: number;
}
export const QASR_RULES = {
  buySeconds: 15,
  liveSeconds: 95,
  objectiveSeconds: 35,
  plantSeconds: 2.5,
  defuseSeconds: 10,
  kitDefuseSeconds: 5,
  pickupRadius: 1.65,
  roundEndSeconds: 5,
  winScore: 5,
  startMoney: 1200,
  maxMoney: 5000,
  rewardWin: 700,
  rewardLose: 450,
  interactRadius: 2.1,
} as const;
export const QASR_COSTS = {
  rifle: 1000,
  armor: 600,
  helmet: 400,
  vest: 600,
  kit: 400,
  ammo: 200,
} as const;
const side = (t: QasrTeam) => (t === 0 ? "CT" : "T");
const sideZone = (t: QasrTeam) => (t === 0 ? "ct" : "t");
const inside = (
  p: { x: number; z: number },
  zone: { x: number; z: number; radius: number },
) => Math.hypot(p.x - zone.x, p.z - zone.z) <= zone.radius;

// The marker and bots use the shared walkable floor, not the top of furniture.
const interactionFloor = (p: QasrParticipant): number | null => {
  const floor = qasrFloorAt(p.x, p.z);
  if (
    p.y !== undefined &&
    (!Number.isFinite(p.y) || Math.abs(p.y - floor) > 0.25)
  )
    return null;
  return qasrPointClear(p.x, p.z, floor) ? floor : null;
};

/**
 * Offline fictional arena rules. The objective, credits and progress are
 * abstract game state only, independent of the scene and physics engine.
 */
export class QasrMatch {
  phase: QasrPhase = "buy";
  round = 1;
  time: number = QASR_RULES.buySeconds;
  scores: [number, number] = [0, 0];
  alive: [number, number] = [5, 5];
  money: number = QASR_RULES.startMoney;
  ownedRifle = false;
  ownedArmor = false;
  boughtAmmo = false;
  ownedHelmet = false;
  ownedVest = false;
  ownedKit = false;
  readonly ownedItems = new Set<string>();
  private readonly equipmentSlots: [string | null, string | null] = [
    null,
    null,
  ];
  private kitOwner: QasrParticipant["id"] | null = null;
  carrierId: QasrParticipant["id"] | null = null;
  droppedBomb: { x: number; z: number } | null = null;
  private lastCarrierX = 0;
  private lastCarrierZ = 0;
  objective: QasrObjective | null = null;
  interaction: QasrInteraction | null = null;
  winner: QasrTeam | null = null;
  message = "Подготовка раунда";
  constructor(
    readonly team: QasrTeam,
    readonly zones: readonly QasrZone[],
    private readonly random: () => number = Math.random,
  ) {
    this.issueRoundLoadout();
  }

  private issueRoundLoadout() {
    this.ownedItems.clear();
    this.equipmentSlots[0] = null;
    this.equipmentSlots[1] = "usp";
    this.ownedItems.add("usp");
    this.ownedItems.add(weaponForTeamKnife(this.team).id);
  }
  canBuy(player: QasrParticipant) {
    return (
      this.phase === "buy" &&
      player.alive &&
      player.team === this.team &&
      this.zones.some((z) => z.id === sideZone(this.team) && inside(player, z))
    );
  }
  private canonical(item: string) {
    // Smooth upgrade for legacy callers. New shop uses catalog IDs directly.
    if (item === "rifle") return this.team === 0 ? "famas" : "ak47";
    return item === "armor" ? "vest" : item;
  }
  hasItem(item: string) {
    return this.ownedItems.has(this.canonical(item));
  }
  purchase(
    item: string,
    player: QasrParticipant,
  ): { ok: boolean; message: string } {
    if (!this.canBuy(player))
      return { ok: false, message: "Покупка только в своей зоне подготовки" };
    const id = this.canonical(item);
    const gear = matchItemById(id);
    const gun = weaponById(id);
    if (
      (!gear && !gun) ||
      (gun && (gun.price <= 0 || gun.slot === 2)) ||
      (gear &&
        gear.team !== "both" &&
        gear.team !== (this.team === 0 ? "ct" : "t")) ||
      (gun && !weaponAllowed(gun, this.team))
    )
      return { ok: false, message: "Предмет недоступен для этой стороны" };
    if (this.hasItem(id))
      return { ok: false, message: "Уже приобретено в этом раунде" };
    const cost = (gear ?? gun)!.price;
    if (this.money < cost)
      return { ok: false, message: "Недостаточно долларов" };
    this.money -= cost;
    if (gun && gun.slot !== 2) {
      const previous = this.equipmentSlots[gun.slot];
      if (previous) this.ownedItems.delete(previous);
      this.equipmentSlots[gun.slot] = id;
      if (gun.slot === 0) this.ownedRifle = true;
    }
    this.ownedItems.add(id);
    if (id === "helmet") this.ownedHelmet = true;
    if (id === "vest") this.ownedArmor = this.ownedVest = true;
    if (id === "kit") {
      this.ownedKit = true;
      this.kitOwner = player.id;
    }
    if (id === "ammo") this.boughtAmmo = true;
    return { ok: true, message: (gear ?? gun)!.name + " · куплено" };
  }
  consumeUtility(id: string, player: QasrParticipant): boolean {
    return (
      isUtilityId(id) &&
      this.ownedItems.has(id) &&
      player.alive &&
      player.team === this.team &&
      (this.phase === "live" || this.phase === "planted") &&
      this.ownedItems.delete(id)
    );
  }
  /** One local token per round. Hidden opponents never need its position. */
  private updateCarrier(roster: readonly QasrParticipant[]) {
    if (this.phase !== "buy" && this.phase !== "live") return;
    if (this.carrierId !== null) {
      const p = roster.find((p) => p.id === this.carrierId && p.team === 1);
      if (p?.alive) {
        this.lastCarrierX = p.x;
        this.lastCarrierZ = p.z;
        return;
      }
      // A token falling from a prop lands on reachable ground, never inside scenery.
      const x = p?.x ?? this.lastCarrierX,
        z = p?.z ?? this.lastCarrierZ;
      if (qasrPointClear(x, z, qasrFloorAt(x, z))) this.droppedBomb = { x, z };
      else {
        const node = QASR_NAV_NODES.reduce((best, n) =>
          Math.hypot(n.x - x, n.z - z) < Math.hypot(best.x - x, best.z - z)
            ? n
            : best,
        );
        this.droppedBomb = { x: node.x, z: node.z };
      }
      this.interaction = null;
      this.carrierId = null;
    }
    const t = roster.filter((p) => p.team === 1 && p.alive);
    if (!t.length) return;
    let next: QasrParticipant | undefined;
    if (this.droppedBomb) {
      const at = this.droppedBomb;
      let nearest = QASR_RULES.pickupRadius + 1e-8;
      const floor = qasrFloorAt(at.x, at.z);
      for (const p of t) {
        const d = Math.hypot(at.x - p.x, at.z - p.z);
        if (d >= nearest) continue;
        const pf = interactionFloor(p);
        if (
          pf !== null &&
          Math.abs(pf - floor) <= 0.3 &&
          qasrLineClear(
            { x: p.x, z: p.z, y: pf + 0.5 },
            { ...at, y: floor + 0.5 },
          )
        ) {
          next = p;
          nearest = d;
        }
      }
    } else {
      const r = this.random();
      next =
        t[
          Number.isFinite(r)
            ? Math.min(t.length - 1, Math.max(0, Math.floor(r * t.length)))
            : 0
        ];
    }
    if (next) {
      this.carrierId = next.id;
      this.lastCarrierX = next.x;
      this.lastCarrierZ = next.z;
      this.droppedBomb = null;
    }
  }
  private intent(p: QasrParticipant): Intent | null {
    if (!p.alive) return null;
    if (this.phase === "live" && p.team === 1 && p.id === this.carrierId) {
      const site = this.zones.find(
        (z) => (z.id === "a" || z.id === "b") && inside(p, z),
      );
      if (
        site &&
        (site.id === "a" || site.id === "b") &&
        interactionFloor(p) !== null
      )
        return { kind: "plant", site: site.id };
    }
    if (
      this.phase === "planted" &&
      p.team === 0 &&
      this.objective &&
      inside(p, { ...this.objective, radius: QASR_RULES.interactRadius })
    ) {
      const floor = interactionFloor(p);
      const targetFloor = qasrFloorAt(this.objective.x, this.objective.z);
      if (
        floor !== null &&
        Math.abs(floor - targetFloor) <= 0.25 &&
        qasrLineClear(
          { x: p.x, y: floor + 0.65, z: p.z },
          { x: this.objective.x, y: targetFloor + 0.4, z: this.objective.z },
        )
      )
        return { kind: "defuse", site: this.objective.site };
    }
    return null;
  }
  canInteract(player: QasrParticipant) {
    return this.intent(player) !== null;
  }
  cancelInteraction() {
    this.interaction = null;
  }
  reset() {
    this.round = 1;
    this.scores = [0, 0];
    this.money = QASR_RULES.startMoney;
    this.startRound();
  }
  private startRound() {
    this.phase = "buy";
    this.time = QASR_RULES.buySeconds;
    this.alive = [5, 5];
    this.ownedRifle = this.ownedArmor = this.boughtAmmo = false;
    this.ownedHelmet = this.ownedVest = this.ownedKit = false;
    this.kitOwner = this.carrierId = null;
    this.droppedBomb = null;
    this.issueRoundLoadout();
    this.objective = null;
    this.interaction = null;
    this.winner = null;
    this.message = "Подготовка раунда";
  }
  private finish(team: QasrTeam, reason: string) {
    this.scores[team]++;
    this.winner = team;
    this.money = Math.min(
      QASR_RULES.maxMoney,
      this.money +
        (team === this.team ? QASR_RULES.rewardWin : QASR_RULES.rewardLose),
    );
    this.interaction = null;
    this.objective = null;
    this.carrierId = this.droppedBomb = null;
    const completed = this.scores[team] >= QASR_RULES.winScore;
    this.phase = completed ? "match-end" : "round-end";
    this.time = completed ? 0 : QASR_RULES.roundEndSeconds;
    this.message =
      (completed ? "Матч: " : "Раунд: ") + side(team) + " · " + reason;
  }

  /** True when a new round requires scene/actor respawn. Call at fixed step. */
  tick(seconds: number, participants: readonly QasrParticipant[]): boolean {
    const dt = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    this.alive = [0, 0];
    for (const p of participants) if (p.alive) this.alive[p.team]++;
    if (this.phase === "match-end") return false;
    if (this.phase === "round-end") {
      this.time = Math.max(0, this.time - dt);
      if (this.time > 1e-8) return false;
      this.round++;
      this.startRound();
      return true;
    }
    this.updateCarrier(participants);
    if (this.phase === "buy") {
      this.time = Math.max(0, this.time - dt);
      if (this.time <= 1e-8) {
        this.phase = "live";
        this.time = QASR_RULES.liveSeconds;
        this.message = "Раунд начался";
      }
      return false;
    }
    // A placed objective remains active even after its originating team is out.
    if (
      this.alive[0] === 0 &&
      (this.alive[1] > 0 || this.phase === "planted")
    ) {
      this.finish(1, "команда вне игры");
      return false;
    }
    if (this.phase === "live" && this.alive[1] === 0) {
      this.finish(0, "команда вне игры");
      return false;
    }

    const eligible = participants.filter((p) => p.interact && this.intent(p));
    // Preserve the current owner's progress; a different owner or site starts anew.
    const existing = eligible.find((p) => {
      if (!this.interaction || p.id !== this.interaction.owner) return false;
      const intent = this.intent(p)!;
      return (
        intent.kind === this.interaction.kind &&
        intent.site === this.interaction.site
      );
    });
    const actor =
      existing ?? eligible.find((p) => p.id === "player") ?? eligible[0];
    if (!actor) this.interaction = null;
    else {
      const intent = this.intent(actor)!;
      const duration =
        intent.kind === "plant"
          ? QASR_RULES.plantSeconds
          : actor.hasKit || actor.id === this.kitOwner
            ? QASR_RULES.kitDefuseSeconds
            : QASR_RULES.defuseSeconds;
      const progress = Math.min(
        1,
        (existing ? this.interaction!.progress : 0) +
          Math.min(dt, this.time) / duration,
      );
      this.interaction = { ...intent, owner: actor.id, progress };
      if (progress >= 1 - 1e-8) {
        this.interaction = null;
        if (intent.kind === "defuse") this.finish(0, "устройство остановлено");
        else {
          this.phase = "planted";
          this.carrierId = this.droppedBomb = null;
          this.objective = { site: intent.site, x: actor.x, z: actor.z };
          this.time = QASR_RULES.objectiveSeconds;
          this.message = "Устройство активно · " + intent.site.toUpperCase();
        }
        return false;
      }
    }

    this.time = Math.max(0, this.time - dt);
    if (this.time <= 1e-8)
      this.finish(this.phase === "planted" ? 1 : 0, "время истекло");
    return false;
  }
}
