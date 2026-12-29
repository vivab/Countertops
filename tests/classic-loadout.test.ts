import test from "node:test";
import assert from "node:assert/strict";
import { QasrMatch, QASR_RULES, type QasrParticipant } from "../src/qasr-match";
import { QASR_ZONES, qasrFloorAt } from "../src/qasr-layout";
import { MATCH_ITEMS } from "../src/match-items";
import { WEAPONS } from "../src/weapon-catalog";
const zone = (id: string) => QASR_ZONES.find((z) => z.id === id)!;
const here = (
  team: 0 | 1,
  id: string,
  place = team === 0 ? "ct" : "t",
): QasrParticipant => {
  const { x, z } = zone(place);
  return { id, team, x, z, y: qasrFloorAt(x, z), alive: true, interact: false };
};
const atSite = (p: QasrParticipant): QasrParticipant => {
  const { x, z } = zone("a");
  return { ...p, x, z, y: qasrFloorAt(x, z), interact: true };
};
test("exactly one randomly selected living T per round, stable across ticks, never CT", () => {
  const squad = [
    here(0, "C"),
    here(1, "T1"),
    here(1, "T2"),
    { ...here(1, "T3"), alive: false },
    here(1, "T4"),
  ];
  for (const [roll, expected] of [
    [0, "T1"],
    [0.4, "T2"],
    [0.99, "T4"],
  ] as const) {
    let calls = 0;
    const m = new QasrMatch(1, QASR_ZONES, () => {
      calls++;
      return roll;
    });
    m.tick(0, squad);
    assert.equal(m.carrierId, expected);
    m.tick(QASR_RULES.buySeconds, squad);
    m.tick(0.1, [...squad].reverse());
    assert.equal(calls, 1);
    assert.equal(m.carrierId, expected);
    for (const p of squad)
      assert.equal(m.canInteract(atSite(p)), p.id === expected);
    m.tick(QASR_RULES.liveSeconds, squad);
    assert.equal(m.carrierId, null);
    assert.equal(m.tick(QASR_RULES.roundEndSeconds, squad), true);
    m.tick(0, squad);
    assert.equal(m.carrierId, expected);
    assert.equal(calls, 2);
  }
});
test("token stays at last ground position; only living T in reach may pick it up", () => {
  const m = new QasrMatch(1, QASR_ZONES, () => 0);
  const c = here(0, "C"),
    t1 = here(1, "T1"),
    t2 = here(1, "T2");
  m.tick(QASR_RULES.buySeconds, [c, t1, t2]);
  const dead = { ...atSite(t1), alive: false },
    at = { x: dead.x, z: dead.z };
  m.tick(0.1, [atSite(c), dead, t2]);
  assert.equal(m.carrierId, null);
  assert.deepEqual(m.droppedBomb, at);
  m.tick(0.3, [atSite(c), dead, { ...atSite(t2), y: 50 }]);
  assert.equal(m.carrierId, null);
  assert.deepEqual(m.droppedBomb, at);
  m.tick(0.1, [atSite(c), dead, atSite(t2)]);
  assert.equal(m.carrierId, "T2");
  assert.equal(m.droppedBomb, null);
  m.tick(QASR_RULES.plantSeconds, [c, dead, atSite(t2)]);
  assert.equal(m.phase, "planted");
  assert.equal(m.carrierId, null);
});
test("CT defuses in 10 seconds, or 5 only for the kit holder; release clears progress", () => {
  for (const [buy, holder, seconds] of [
    [false, "player", 10],
    [true, "player", 5],
    [true, "C2", 10],
  ] as const) {
    const m = new QasrMatch(0, QASR_ZONES),
      ct = here(0, "player"),
      t = here(1, "T");
    if (buy) assert.ok(m.purchase("kit", ct).ok);
    m.tick(15, [ct, t]);
    m.tick(2.5, [ct, atSite(t)]);
    const stop = atSite(here(0, holder));
    m.tick(1, [stop, t]);
    assert.equal(m.interaction?.progress, 1 / seconds);
    m.tick(0.02, [{ ...stop, interact: false }, t]);
    assert.equal(m.interaction, null);
    m.tick(seconds - 0.01, [stop, t]);
    assert.equal(m.phase, "planted");
    m.tick(0.01, [stop, t]);
    assert.equal(m.phase, "round-end");
    assert.equal(m.winner, 0);
  }
});
test("helmet and vest purchased independently for exactly $1000; CT-only kit and bounds", () => {
  for (const team of [0, 1] as const) {
    const m = new QasrMatch(team, QASR_ZONES),
      p = here(team, "player");
    assert.ok(m.hasItem("usp"));
    assert.ok(m.hasItem(team === 0 ? "knife-ct" : "knife-t"));
    assert.ok(m.purchase("helmet", p).ok);
    assert.ok(m.ownedHelmet);
    assert.ok(!m.ownedVest);
    assert.equal(m.money, 800);
    assert.ok(m.purchase("vest", p).ok);
    assert.ok(m.ownedVest);
    assert.equal(m.money, 200);
    assert.ok(!m.purchase("helmet", p).ok);
    assert.equal(m.money, 200);
    m.reset();
    assert.ok(!m.ownedHelmet && !m.ownedVest);
    assert.equal(m.purchase("kit", p).ok, team === 0);
    assert.equal(m.purchase("molotov", p).ok, team === 1);
    assert.equal(m.purchase("incendiary", p).ok, team === 0);
    assert.ok(
      !m.consumeUtility(team === 0 ? "incendiary" : "molotov", p),
      "cannot consume during preparation",
    );
    m.tick(15, [p, here(team === 0 ? 1 : 0, "opponent")]);
    const item = team === 0 ? "incendiary" : "molotov";
    assert.ok(m.consumeUtility(item, p));
    assert.ok(!m.consumeUtility(item, p));
    assert.ok(!m.hasItem(item));
  }
});
test("every side-eligible shop row buys at catalog price; slot replacement and round reset", () => {
  for (const team of [0, 1] as const)
    for (const entry of [...WEAPONS, ...MATCH_ITEMS]) {
      const m = new QasrMatch(team, QASR_ZONES),
        p = here(team, "player");
      m.money = QASR_RULES.maxMoney;
      const eligible =
        (entry.team === "both" || entry.team === (team === 0 ? "ct" : "t")) &&
        entry.category !== "knives" &&
        entry.id !== "usp";
      assert.equal(m.purchase(entry.id, p).ok, eligible, entry.id);
      assert.equal(m.money, QASR_RULES.maxMoney - (eligible ? entry.price : 0));
      if (eligible) assert.ok(m.hasItem(entry.id));
      assert.ok(!m.purchase(entry.id, p).ok);
    }
  const m = new QasrMatch(1, QASR_ZONES),
    p = here(1, "player");
  m.money = 4000;
  assert.ok(m.purchase("ak47", p).ok);
  assert.ok(m.purchase("galil", p).ok);
  assert.ok(!m.hasItem("ak47"));
  assert.ok(m.hasItem("galil"));
  assert.ok(m.hasItem("usp"));
  assert.ok(m.purchase("deagle", p).ok);
  assert.ok(!m.hasItem("usp"));
  m.reset();
  assert.ok(!m.hasItem("galil"));
  assert.ok(!m.hasItem("deagle"));
  assert.ok(m.hasItem("usp"));
});
