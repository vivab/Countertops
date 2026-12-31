import test, { before } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readFileSync } from "node:fs";
import R from "@dimforge/rapier3d-compat";
import { QasrBots, findQasrPath, type QasrPoint } from "../src/qasr-bots";
import {
  QASR_SPAWNS,
  QASR_NAV_NODES,
  QASR_ZONES,
  QASR_SOLIDS,
  qasrEdgeClear,
  qasrFloorAt,
  qasrPointClear,
} from "../src/qasr-layout";
import type { Kit } from "../src/models";

let make: Kit;
before(async () => {
  await R.init();
  const kit = (
    await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync("public/kit.glb")).buffer,
      "",
    )
  ).scene;
  kit.traverse((o) => {
    if (o.userData.name) o.name = o.userData.name;
  });
  make = (name) => kit.getObjectByName(name)!.clone();
});
const distance = (a: QasrPoint, b: QasrPoint) =>
  Math.hypot(a.x - b.x, a.z - b.z);

test("QASR waypoint paths reach both objectives without crossing geometry", () => {
  for (const spawn of [...QASR_SPAWNS.ct, ...QASR_SPAWNS.t]) {
    for (const zone of QASR_ZONES.filter((z) => z.id === "a" || z.id === "b")) {
      const to = { x: zone.x, y: qasrFloorAt(zone.x, zone.z), z: zone.z };
      const path = findQasrPath(spawn, to, 17);
      assert.ok(path.length, "no path to " + zone.id);
      let from: QasrPoint = spawn;
      for (const p of path) {
        assert.ok(qasrEdgeClear(from, p), "blocked edge to " + zone.id);
        from = p;
      }
      assert.ok(distance(from, to) < 2, "objective not reachable");
    }
  }
});

test("QASR has nine navigable bots, bounded tags and clean round resets", () => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.createCollider(
    R.ColliderDesc.cuboid(100, 0.25, 100).setTranslation(0, -0.25, 0),
  );
  for (const solid of QASR_SOLIDS)
    world.createCollider(
      R.ColliderDesc.cuboid(
        solid.w / 2,
        solid.h / 2,
        solid.d / 2,
      ).setTranslation(solid.x, (solid.y ?? 0) + solid.h / 2, solid.z),
    );
  const baseline = world.colliders.len();
  const bots = new QasrBots(make, new T.Scene(), world);
  try {
    bots.reset(0, 1);
    assert.equal(bots.bots.length, 9);
    assert.equal(bots.alive(0), 4);
    assert.equal(bots.alive(1), 5);
    assert.equal(world.colliders.len(), baseline + 108);
    let tags = 0;
    const player = {
      team: 0 as const,
      alive: false,
      position: new T.Vector3(),
      onTag: () => {
        tags++;
      },
    };
    const initial = bots.bots.map((b) => b.position.clone());
    for (let i = 0; i < 60; i++) {
      bots.update(1 / 60, player, {
        phase: "buy",
        round: 1,
        objective: null,
      });
      world.step();
    }
    assert.equal(tags, 0);
    assert.ok(
      bots.bots.every((b, i) => distance(b.position, initial[i]) < 0.001),
    );
    const travelByBot = initial.map(() => 0);
    for (let i = 0; i < 1200; i++) {
      const old = bots.bots.map((b) => b.position.clone());
      bots.update(1 / 60, player, {
        phase: "live",
        round: 1,
        objective: null,
      });
      world.step();
      for (const [j, b] of bots.bots.entries()) {
        if (!b.alive) continue;
        assert.ok(distance(b.position, old[j]) < 0.08, "bot teleported");
        assert.ok(
          qasrPointClear(b.position.x, b.position.z, b.position.y, 0.36),
          "bot entered wall",
        );
        assert.ok(
          Math.abs(b.position.y - qasrFloorAt(b.position.x, b.position.z)) <
            0.001,
          "bot floor mismatch",
        );
        travelByBot[j] = Math.max(
          travelByBot[j],
          distance(b.position, initial[j]),
        );
      }
    }
    assert.ok(
      travelByBot.every((d) => d > 5),
      "bots did not navigate: " + travelByBot,
    );
    // Restore nine actors, including all sensors removed from ragdolls.
    bots.reset(0, 2);
    assert.equal(world.bodies.len(), 0);
    assert.equal(world.impulseJoints.len(), 0);
    assert.equal(world.colliders.len(), baseline + 108);
    const b = bots.bots[0];
    b.actor.damage(b.actor.parts[1], 200, new T.Vector3(1, 0, 0));
    assert.ok(!b.alive);
    assert.equal(bots.alive(b.team), 3);
    bots.reset(1, 3);
    assert.equal(bots.bots.length, 9);
    assert.equal(bots.alive(0), 5);
    assert.equal(bots.alive(1), 4);
    assert.equal(world.bodies.len(), 0);
    assert.equal(world.impulseJoints.len(), 0);
    assert.equal(world.colliders.len(), baseline + 108);
  } finally {
    bots.dispose();
    assert.equal(world.colliders.len(), baseline);
    world.free();
  }
});

test("virtual player cannot walk through a living bot; hit sensors and reset survive", async () => {
  const { Player } = await import("../src/simulation");
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.createCollider(
    R.ColliderDesc.cuboid(100, 0.25, 100).setTranslation(0, -0.25, 0),
  );
  const player = new Player(world),
    baseline = world.colliders.len();
  const bots = new QasrBots(make, new T.Scene(), world);
  try {
    bots.reset(0, 1);
    const bot = bots.bots[0],
      start = { x: bot.position.x, y: 0.92, z: bot.position.z + 2 };
    player.body.setTranslation(start, true);
    world.step();
    const tick = (x: number, z: number) => {
      player.move(x, z, 0, 3, false, false);
      const p = player.body.translation();
      bots.update(
        1 / 60,
        {
          team: 0,
          position: { x: p.x, y: p.y - 0.9, z: p.z },
          alive: true,
          onTag: () => {},
        },
        { phase: "buy", round: 1, objective: null },
      );
      world.step();
      return player.body.translation();
    };
    let min = Infinity;
    for (let i = 0; i < 100; i++)
      min = Math.min(min, distance(tick(0, -1), bot.position));
    assert.ok(
      min > 0.6 && player.body.translation().z > bot.position.z,
      "player penetrated living bot",
    );
    assert.ok(bot.actor.bodyCollider?.isEnabled());
    const ray = world.castRayAndGetNormal(
      new R.Ray(
        { x: bot.position.x, y: 1.3, z: bot.position.z + 2 },
        { x: 0, y: 0, z: -1 },
      ),
      6,
      true,
      undefined,
      undefined,
      player.capsule,
      undefined,
      (c) => c.isSensor(),
    );
    assert.ok(
      ray && bot.actor.parts.some((p) => p.collider === ray.collider),
      "solid capsule hid hit sensors",
    );
    for (let i = 0; i < 40; i++) tick(1, 0);
    for (let i = 0; i < 70; i++) tick(0, -1);
    assert.ok(
      player.body.translation().z < bot.position.z - 0.7,
      "player could not walk around bot",
    );
    bot.actor.damage(bot.actor.parts[1], 200, new T.Vector3(1, 0, 0));
    assert.equal(bot.actor.bodyCollider?.isEnabled(), false);
    player.body.setTranslation(start, true);
    player.vx = player.vy = player.vz = 0;
    world.step();
    min = Infinity;
    for (let i = 0; i < 100; i++)
      min = Math.min(min, distance(tick(0, -1), bot.position));
    assert.ok(
      min < 0.2 && player.body.translation().z < bot.position.z - 0.7,
      "invisible obstacle after elimination",
    );
    bots.reset(0, 2);
    world.step();
    assert.ok(bot.actor.bodyCollider?.isEnabled());
    assert.equal(world.colliders.len(), baseline + 108);
    assert.equal(world.bodies.len(), 1);
    assert.equal(world.impulseJoints.len(), 0);
  } finally {
    bots.dispose();
    assert.equal(world.colliders.len(), baseline);
    world.free();
  }
});

test("TDM respawns one virtual actor, avoids occupied spawn and does not leak physics objects", () => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.createCollider(
    R.ColliderDesc.cuboid(100, 0.25, 100).setTranslation(0, -0.25, 0),
  );
  const bots = new QasrBots(make, new T.Scene(), world);
  try {
    bots.reset(0, 1);
    const b = bots.bots[0],
      teammate = bots.bots[1],
      original = b.actor;
    const base = QASR_SPAWNS.ct[b.slot];
    const otherPos = teammate.position.clone();
    assert.equal(bots.respawn("missing"), false);
    assert.equal(bots.respawn(b.id), false);
    const before = [
      world.bodies.len(),
      world.colliders.len(),
      world.impulseJoints.len(),
    ];
    for (let i = 0; i < 16; i++) {
      b.actor.damage(b.actor.parts[1], 200, new T.Vector3(1, 0, 0));
      assert.equal(b.alive, false);
      assert.ok(world.bodies.len() > before[0]);
      assert.ok(bots.respawn(b.id, base));
      world.step();
      assert.equal(b.actor, original);
      assert.equal(b.actor.hp, 100);
      assert.ok(b.actor.bodyCollider?.isEnabled());
      assert.ok(b.actor.parts.every((p) => p.collider.isEnabled()));
      assert.ok(distance(b.position, base) >= 1.15, "spawn inside human");
      assert.ok(qasrPointClear(b.position.x, b.position.z, b.position.y, 0.42));
      assert.ok(
        bots.bots.every(
          (other) =>
            other === b || distance(other.position, b.position) >= 1.15,
        ),
      );
      assert.deepEqual(
        [world.bodies.len(), world.colliders.len(), world.impulseJoints.len()],
        before,
      );
      assert.deepEqual(teammate.position.toArray(), otherPos.toArray());
    }
    const p = bots.findSpawn(0, 0);
    assert.ok(p);
    assert.ok(bots.bots.every((other) => distance(other.position, p) >= 1.15));
  } finally {
    bots.dispose();
    world.free();
  }
});

test("TDM agents use distinct movement styles and leave the objective to objective mode", () => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const bots = new QasrBots(make, new T.Scene(), world);
  try {
    bots.reset(1, 1);
    const player = {
      team: 1 as const,
      alive: false,
      position: new T.Vector3(),
      onTag: () => {},
    };
    const tdm = {
      mode: "tdm" as const,
      phase: "live" as const,
      round: 1,
      objective: null,
    };
    for (let i = 0; i < 450; i++) {
      const before = bots.bots.map((b) => b.position.clone());
      bots.update(1 / 60, player, tdm);
      world.step();
      for (const [j, b] of bots.bots.entries()) {
        assert.equal(b.wantsObjective, false);
        assert.ok(distance(before[j], b.position) < 0.08);
        assert.ok(qasrPointClear(b.position.x, b.position.z, b.position.y));
        assert.ok(b.gait >= 0 && b.gait <= 1);
      }
    }
    assert.equal(new Set(bots.bots.map((b) => b.style.name)).size, 3);
    assert.ok(new Set(bots.bots.map((b) => b.destinationPoint)).size >= 5);
    assert.ok(bots.bots.some((b) => b.gait > 0.5));
    const objective = { ...tdm, mode: "match" as const };
    bots.update(1 / 60, player, objective);
    const owner = bots.bots.find((b) => b.wantsObjective)!;
    assert.equal(owner.team, 1);
    for (let i = 0; i < 30; i++) {
      bots.update(1 / 60, player, objective);
      world.step();
    }
    assert.equal(bots.bots.filter((b) => b.wantsObjective).length, 1);
    assert.equal(
      bots.bots.find((b) => b.wantsObjective),
      owner,
    );
    owner.actor.damage(owner.actor.parts[1], 200, new T.Vector3(1, 0, 0));
    bots.update(1 / 60, player, objective);
    const next = bots.bots.filter((b) => b.wantsObjective);
    assert.equal(next.length, 1);
    assert.notEqual(next[0], owner);
    assert.equal(next[0].team, 1);
    assert.equal(next[0].alive, true);
  } finally {
    bots.dispose();
    world.free();
  }
});

test("occupied MID waypoints shift a later patrol onto an open branch", () => {
  const from = QASR_NAV_NODES.find((n) => n.id === "mid-south")!;
  const to = QASR_NAV_NODES.find((n) => n.id === "mid-north")!;
  const first = findQasrPath(from, to, 1);
  const reservations = new Map(first.slice(0, -1).map((n) => [n, 4.5]));
  const next = findQasrPath(from, to, 1, reservations);
  assert.ok(first.length && next.length);
  assert.notDeepEqual(first, next);
  assert.equal(next.at(-1), to);
  assert.ok(next.slice(0, -1).every((n) => !reservations.has(n)));
  let prev: QasrPoint = from;
  for (const n of next) {
    assert.ok(qasrEdgeClear(prev, n));
    prev = n;
  }
});

test("objective bots follow the actual carrier, recover the token, and leave player-owned token alone", () => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const bots = new QasrBots(make, new T.Scene(), world);
  try {
    bots.reset(1, 1);
    const player = {
      team: 1 as const,
      alive: true,
      position: QASR_SPAWNS.t[0],
      onTag: () => {},
    };
    const carrier = bots.bots.find((b) => b.team === 1)!;
    const goal = {
      mode: "match" as const,
      phase: "live" as const,
      round: 1,
      objective: null,
      carrierId: carrier.id,
    };
    bots.update(1 / 60, player, goal);
    assert.deepEqual(
      bots.bots.filter((b) => b.wantsObjective).map((b) => b.id),
      [carrier.id],
    );
    bots.update(1 / 60, player, { ...goal, carrierId: "player" });
    assert.ok(!bots.bots.some((b) => b.wantsObjective));
    const drop = QASR_SPAWNS.t[3];
    bots.update(1 / 60, player, {
      ...goal,
      carrierId: null,
      droppedBomb: drop,
    });
    const courier = bots.bots.find((b) => b.wantsObjective)!;
    assert.equal(courier.team, 1);
    assert.equal(courier.destinationPoint?.x, drop.x);
    assert.equal(courier.destinationPoint?.z, drop.z);
    // Same courier switching from pickup to plant must invalidate its cached route.
    bots.update(1 / 60, player, {
      ...goal,
      carrierId: courier.id,
      droppedBomb: null,
    });
    assert.equal(
      courier.destinationPoint?.x,
      QASR_ZONES.find((z) => z.id === "a")!.x,
    );
    assert.ok(bots.bots.filter((b) => b.hasKit).every((b) => b.team === 0));
  } finally {
    bots.dispose();
    world.free();
  }
});

test("smoke occlusion and flash suppression stop virtual bot tags, with clean reset", () => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const bots = new QasrBots(make, new T.Scene(), world);
  try {
    bots.reset(1, 1);
    const guard = bots.bots.find((b) => b.team === 0)!;
    let tags = 0;
    const player = {
      team: 1 as const,
      alive: true,
      position: {
        x: guard.position.x + 1.5,
        y: guard.position.y,
        z: guard.position.z,
      },
      onTag: () => {
        tags++;
      },
    };
    for (const bot of bots.bots)
      if (bot !== guard)
        bot.actor.damage(bot.actor.parts[1], 200, new T.Vector3(1, 0, 0));
    const goal = {
      phase: "live" as const,
      mode: "tdm" as const,
      round: 1,
      objective: null,
    };
    guard.cooldown = 0;
    guard.think = 0;
    guard.target = "player";
    bots.update(0.016, player, { ...goal, blocksSight: () => true });
    assert.equal(tags, 0);
    guard.flash(1.5);
    guard.think = 0;
    for (let i = 0; i < 60; i++) bots.update(1 / 60, player, goal);
    assert.equal(tags, 0);
    assert.ok(guard.flashLeft > 0);
    assert.equal(guard.target, null);
    for (let i = 0; i < 90; i++) bots.update(1 / 60, player, goal);
    assert.ok(tags > 0);
    guard.flash(2);
    bots.reset(1, 2);
    assert.equal(guard.flashLeft, 0);
  } finally {
    bots.dispose();
    world.free();
  }
});

test("nearby allied helper approaches a marked platform and cancels when request or game state ends", () => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const bots = new QasrBots(make, new T.Scene(), world);
  try {
    bots.reset(0, 1);
    const player = {
      team: 0 as const,
      alive: true,
      position: { x: -10, z: 4.7, y: 0 },
      wantsBoost: true,
      onTag: () => {},
    };
    const helper = bots.bots.find((b) => b.team === 0)!;
    helper.position.set(-7.3, 0, 4.7);
    assert.ok(qasrPointClear(helper.position.x, helper.position.z, 0));
    const goal = {
      mode: "tdm" as const,
      phase: "live" as const,
      round: 1,
      objective: null,
      blocksSight: () => true,
    };
    for (let i = 0; i < 180; i++) {
      const before = helper.position.clone();
      bots.update(1 / 60, player, goal);
      assert.ok(
        distance(before, helper.position) < 0.08,
        "helper must not teleport",
      );
      if (helper.boostReady) break;
    }
    assert.ok(
      helper.boostAssist && helper.boostReady,
      "helper reaches support position",
    );
    assert.ok(bots.bots.every((b) => !b.boostAssist || b === helper));
    assert.ok(distance(helper.position, player.position) < 1.85);
    const standby = helper.position.clone();
    for (let i = 0; i < 40; i++) bots.update(1 / 60, player, goal);
    assert.ok(
      distance(standby, helper.position) < 0.01,
      "ready helper remains in place",
    );
    player.wantsBoost = false;
    for (let i = 0; i < 60; i++) bots.update(1 / 60, player, goal);
    assert.ok(!helper.boostAssist && !helper.boostReady);
    bots.reset(0, 1);
    helper.position.set(-9.0, 0, 4.7);
    player.wantsBoost = true;
    bots.update(1 / 60, player, goal);
    assert.ok(helper.boostReady);
    bots.update(1 / 60, player, { ...goal, phase: "round-end" });
    assert.ok(!helper.boostAssist && !helper.boostReady);
  } finally {
    bots.dispose();
    world.free();
  }
});

test("the helper never abandons an assigned token route and a long-held request has a finite timeout", () => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const bots = new QasrBots(make, new T.Scene(), world);
  try {
    bots.reset(1, 1);
    const player = {
      team: 1 as const,
      alive: true,
      position: { x: -10, z: 4.7, y: 0 },
      wantsBoost: true,
      onTag: () => {},
    };
    const carrier = bots.bots.find((b) => b.team === 1)!;
    carrier.position.set(-9.0, 0, 4.7);
    const goal = {
      mode: "match" as const,
      phase: "live" as const,
      round: 1,
      objective: null,
      carrierId: carrier.id,
      blocksSight: () => true,
    };
    bots.update(1 / 60, player, goal);
    assert.ok(carrier.wantsObjective);
    assert.ok(!carrier.boostAssist);
    bots.reset(1, 1);
    carrier.position.set(-9.0, 0, 4.7);
    const tdm = { ...goal, mode: "tdm" as const };
    bots.update(1 / 60, player, tdm);
    assert.ok(carrier.boostReady);
    for (let i = 0; i < 420; i++) bots.update(1 / 60, player, tdm);
    assert.ok(!bots.bots.some((b) => b.boostAssist));
  } finally {
    bots.dispose();
    world.free();
  }
});

test("each bot pays independently, switches the actual GLB and uses a team-legal weapon", async () => {
  const { QASR_RULES, QASR_COSTS } = await import("../src/qasr-match");
  const { weaponAllowed } = await import("../src/weapon-catalog");
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const bots = new QasrBots(make, new T.Scene(), world);
  const loadouts = new Set<string>();
  try {
    for (let round = 1; round <= 8; round++) {
      bots.reset(0, round);
      for (const b of bots.bots) {
        const before = b.shop.money;
        assert.equal(b.actor.gun.name, "npc_usp");
        b.purchase(round, false);
        const price =
          (b.gun.id === "usp" ? 0 : b.gun.price) +
          (b.hasKit ? QASR_COSTS.kit : 0);
        assert.ok(weaponAllowed(b.gun, b.team));
        assert.ok(b.shop.money >= 0);
        assert.equal(b.shop.money, before - price);
        b.purchase(round, false);
        assert.equal(b.shop.money, before - price);
        assert.equal(b.actor.gun.name, "npc_" + b.gun.id);
        assert.ok(b.actor.gun.getObjectByName("mag"));
        assert.ok(b.actor.gun.getObjectByName("bolt"));
        assert.equal(b.actor.hands.length, 2);
        assert.equal(b.actor.hands[0].parent, b.actor.gun);
        assert.equal(b.ammo, b.gun.capacity);
        loadouts.add(b.gun.id);
        b.shop.reward(1);
        assert.equal(
          b.shop.money,
          Math.min(
            QASR_RULES.maxMoney,
            before -
              price +
              (b.team ? QASR_RULES.rewardWin : QASR_RULES.rewardLose),
          ),
        );
      }
    }
    assert.ok(loadouts.size >= 7);
    for (const id of ["m16", "akr12", "ak47", "scout"])
      assert.ok(loadouts.has(id), id);
    bots.reset(0, 1);
    assert.ok(bots.bots.every((b) => b.shop.money === QASR_RULES.startMoney));
  } finally {
    bots.dispose();
    world.free();
  }
});

test("bot finishes reloading with the actual reserve and does not shoot through a teammate", () => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const bots = new QasrBots(make, new T.Scene(), world);
  try {
    bots.reset(1, 1);
    const [a, b] = bots.bots;
    for (const bot of bots.bots.slice(2))
      bot.actor.damage(bot.actor.parts[1], 200, new T.Vector3(1, 0, 0));
    const p = a.position;
    a.purchase(1, true);
    a.ammo = 0;
    a.reserve = 3;
    a.cooldown = 0;
    const goal = {
      phase: "live" as const,
      mode: "tdm" as const,
      round: 1,
      objective: null,
    };
    const player = {
      alive: false,
      team: 1 as const,
      position: { x: p.x, y: p.y, z: p.z + 2.6 },
      onTag: () => {},
    };
    for (let i = 0; i < Math.ceil(a.gun.reload * 60) + 4; i++) {
      a.yieldClock = b.yieldClock = 1;
      bots.update(1 / 60, player, goal);
      if (i === 6) assert.ok(a.reloadLeft > 0);
    }
    assert.equal(a.ammo, 3);
    assert.equal(a.reserve, 0);
    b.position.set(p.x, p.y, p.z + 1.25);
    player.alive = true;
    a.actor.model.rotation.y = 0;
    for (let i = 0; i < 70; i++) {
      a.yieldClock = b.yieldClock = 1;
      bots.update(1 / 60, player, goal);
    }
    assert.equal(a.ammo, 3);
    b.position.x += 2;
    for (let i = 0; i < 20 && a.ammo === 3; i++)
      bots.update(1 / 60, player, goal);
    assert.equal(a.ammo, 2);
    const budget = a.shop.money;
    for (let i = 0; i < 120 && a.gun.slot === 0; i++)
      bots.update(1 / 60, player, goal);
    assert.equal(a.actor.gun.name, "npc_usp");
    assert.equal(a.ammo, 12);
    assert.equal(a.shop.money, budget);
    a.ammo = a.reserve = 0;
    bots.update(1 / 60, player, goal);
    assert.equal(a.ammo, 0, "no unlimited sidearm refills");
  } finally {
    bots.dispose();
    world.free();
  }
});
