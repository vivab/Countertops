import assert from "node:assert/strict";
import { test } from "node:test";
import R from "@dimforge/rapier3d-compat";
import { Player } from "../src/simulation";
import {
  QASR_BOUNDS,
  QASR_SOLIDS,
  QASR_ZONES,
  QASR_SPAWNS,
  QASR_NAV_NODES,
  QASR_NAV_EDGES,
  QASR_OUTLINE,
  QASR_BOOSTS,
  qasrInside,
  qasrCanBoost,
  qasrFloorAt,
  qasrPointClear,
  qasrEdgeClear,
  qasrLineClear,
} from "../src/qasr-layout";
const nodes = new Map(QASR_NAV_NODES.map((n) => [n.id, n]));
const adj = new Map(QASR_NAV_NODES.map((n) => [n.id, new Set<string>()]));
for (const [a, b] of QASR_NAV_EDGES) {
  adj.get(a)!.add(b);
  adj.get(b)!.add(a);
}
function shortest(start: string, goal: string, deny = new Set<string>()) {
  const costs = new Map([[start, 0]]),
    open = new Set(nodes.keys());
  while (open.size) {
    let best = Infinity,
      at = "";
    for (const id of open) {
      const d = costs.get(id) ?? Infinity;
      if (d < best) {
        best = d;
        at = id;
      }
    }
    if (!at) return Infinity;
    if (at === goal) return best;
    open.delete(at);
    const a = nodes.get(at)!;
    for (const n of adj.get(at)!) {
      if (deny.has(n) || !open.has(n)) continue;
      const b = nodes.get(n)!,
        d = best + Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y);
      if (d < (costs.get(n) ?? Infinity)) costs.set(n, d);
    }
  }
  return Infinity;
}
test("ridge perimeter is closed, visibly irregular and enforced outside its concave corners", () => {
  const b = QASR_BOUNDS,
    o = QASR_OUTLINE;
  const area =
    Math.abs(
      o.reduce(
        (acc, p, i) =>
          acc + p.x * o[(i + 1) % o.length].z - p.z * o[(i + 1) % o.length].x,
        0,
      ),
    ) / 2;
  assert.ok(o.length >= 16);
  // 0.6 enclosed area was 3458 square units. The new perimeter contains
  // real linked districts rather than just scenery scaling.
  assert.ok(area >= 5900 && area / 3458 > 1.7);
  assert.ok(area / ((b.maxX - b.minX) * (b.maxZ - b.minZ)) < 0.8);
  for (let i = 0; i < o.length; i++) {
    const a = o[i],
      c = o[(i + 1) % o.length],
      wall = QASR_SOLIDS.find((s) => s.id === "ridge-" + i)!;
    assert.equal(wall.x, (a.x + c.x) / 2);
    assert.equal(wall.z, (a.z + c.z) / 2);
    assert.ok(wall.h > 4);
    assert.ok(!qasrPointClear(wall.x, wall.z, 0));
  }
  for (const [x, z] of [
    [-45, 28],
    [35, -36],
    [46, 1],
    [-39, -33],
    [29, 34],
  ]) {
    assert.ok(!qasrInside(x, z));
    assert.ok(!qasrPointClear(x, z, 0));
  }
  assert.equal(new Set(QASR_SOLIDS.map((s) => s.id)).size, QASR_SOLIDS.length);
  for (const s of QASR_SOLIDS) {
    assert.ok(
      [s.x, s.z, s.w, s.d, s.h, s.y ?? 0].every(Number.isFinite) &&
        s.w > 0 &&
        s.d > 0 &&
        s.h > 0 &&
        (s.y ?? 0) >= 0,
    );
    assert.ok(
      s.x - s.w / 2 >= b.minX &&
        s.x + s.w / 2 <= b.maxX &&
        s.z - s.d / 2 >= b.minZ &&
        s.z + s.d / 2 <= b.maxZ,
      s.id,
    );
  }
});
test("all graph links, team spawns, interiors and objective pads are physically traversable", () => {
  assert.equal(nodes.size, QASR_NAV_NODES.length);
  for (const n of nodes.values()) {
    assert.ok(qasrPointClear(n.x, n.z, n.y), n.id);
    assert.equal(n.y, qasrFloorAt(n.x, n.z));
  }
  for (const [a, b] of QASR_NAV_EDGES) {
    const p = nodes.get(a)!,
      q = nodes.get(b)!;
    assert.ok(p && q && a !== b);
    assert.ok(qasrEdgeClear(p, q) && qasrEdgeClear(q, p), a + " ↔ " + b);
  }
  const seen = new Set<string>(),
    queue = ["ct"];
  while (queue.length) {
    const id = queue.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...adj.get(id)!);
  }
  assert.equal(seen.size, nodes.size);
  for (const side of ["ct", "t"] as const) {
    const sp = QASR_SPAWNS[side];
    assert.equal(sp.length, 5);
    const buy = QASR_ZONES.find((z) => z.id === side)!;
    for (const [i, s] of sp.entries()) {
      assert.ok(qasrEdgeClear(s, nodes.get(side)!));
      assert.ok(Math.hypot(s.x - buy.x, s.z - buy.z) < buy.radius);
      for (const other of sp.slice(i + 1))
        assert.ok(Math.hypot(s.x - other.x, s.z - other.z) > 0.72);
    }
  }
  for (const id of ["a", "b", "west", "east"]) {
    const z = QASR_ZONES.find((z) => z.id === id)!,
      n = nodes.get(id)!;
    assert.equal(n.x, z.x);
    assert.equal(n.z, z.z);
  }
  assert.ok(
    qasrLineClear({ x: -27, y: 1.55, z: 2 }, { x: -27, y: 1.55, z: 13 }),
  );
  assert.ok(!qasrLineClear({ x: -27, y: 6, z: 8 }, { x: -27, y: 0.5, z: 8 }));
  assert.ok(
    qasrLineClear({ x: 17.2, y: 1.55, z: 0 }, { x: 17.2, y: 1.55, z: 10 }),
  );
  assert.ok(!qasrLineClear({ x: 17.2, y: 6, z: 5 }, { x: 17.2, y: 0.5, z: 5 }));
  assert.ok(
    qasrLineClear(
      { x: -14.8, y: 1.65, z: -4.8 },
      { x: -8.4, y: 1.65, z: -4.8 },
    ),
  );
  assert.ok(
    !qasrLineClear({ x: -11.8, y: 6, z: -4.8 }, { x: -11.8, y: 0.7, z: -4.8 }),
  );
  assert.ok(qasrPointClear(-36,4,0));
  assert.ok(qasrPointClear(37.5,1.3,0));
  assert.ok(qasrLineClear({x:-36,y:1.55,z:-3.8},{x:-36,y:1.55,z:10.4}));
  assert.ok(qasrLineClear({x:37,y:1.55,z:-6.5},{x:37,y:1.55,z:9.1}));
  assert.ok(!qasrLineClear({x:-36,y:6,z:4},{x:-36,y:.5,z:4}));
  assert.ok(!qasrLineClear({x:37.5,y:6,z:1.3},{x:37.5,y:.5,z:1.3}));
});
test("measured team access: CT arrives first on both sites; both sides have alternatives", () => {
  const lengths = (team: string) => ["a", "b"].map((id) => shortest(team, id));
  const ct = lengths("ct"),
    t = lengths("t");
  for (let i = 0; i < 2; i++) {
    assert.ok(
      ct[i] < t[i] * 0.8 && ct[i] > t[i] * 0.45,
      JSON.stringify({ ct, t }),
    );
  }
  assert.ok(Math.max(...ct) / Math.min(...ct) < 1.17);
  assert.ok(Math.max(...t) / Math.min(...t) < 1.18);
  // Both teams keep access after closing each district's primary doorway.
  for (const side of ["ct", "t"])
    for (const site of ["a", "b"])
      for (const closed of [
        "east",
        "west",
        "bath-inner",
        "center-south",
        "east-arch",
        "b-north-entry",
        "a-south-base",
      ]) {
        assert.ok(
          Number.isFinite(shortest(side, site, new Set([closed]))),
          side + " " + site + " " + closed,
        );
      }
  for (const side of ["ct", "t"])
    for (const site of ["a", "b"]) {
      const a = nodes.get(side)!,
        b = nodes.get(site)!;
      assert.ok(
        !qasrLineClear({ ...a, y: 1.5 }, { ...b, y: b.y + 1.5 }),
        side + " should not see the site from spawn",
      );
    }
  // Each added district is connected to both sites and both spawn entrances.
  for (const id of ["west","east","caravan-garden","west-trader-court","arrival-east-market"])
    for (const target of ["ct","t","a","b"])
      assert.ok(Number.isFinite(shortest(id,target)),id+" → "+target);
});
test("all 25 opposing spawn pairs are mutually hidden at standing head/chest heights", () => {
  for (const [i, t] of QASR_SPAWNS.t.entries())
    for (const [j, ct] of QASR_SPAWNS.ct.entries())
      for (const eye of [1.65, 1.8])
        for (const target of [0.95, 1.2, 1.65, 1.8]) {
          assert.ok(
            !qasrLineClear({ ...t, y: t.y + eye }, { ...ct, y: ct.y + target }),
            `T${i} → CT${j}`,
          );
          assert.ok(
            !qasrLineClear({ ...ct, y: ct.y + eye }, { ...t, y: t.y + target }),
            `CT${j} → T${i}`,
          );
        }
});
const mk = (x: number, z: number) => {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.createCollider(
    R.ColliderDesc.cuboid(54, 0.25, 54).setTranslation(0, -0.25, 0),
  );
  for (const s of QASR_SOLIDS)
    world.createCollider(
      R.ColliderDesc.cuboid(s.w / 2, s.h / 2, s.d / 2).setTranslation(
        s.x,
        (s.y ?? 0) + s.h / 2,
        s.z,
      ),
    );
  const p = new Player(world);
  p.body.setTranslation({ x, y: qasrFloorAt(x, z) + 0.92, z }, true);
  world.step();
  for (let n = 0; n < 30; n++) {
    p.move(0, 0, 0, 3, false, false);
    world.step();
  }
  return { world, p };
};
test("actual player climbs both A stairs, new garden stairs and crosses indoor buildings in both directions", async () => {
  await R.init();
  for (const [x, z, ex, ez] of [
    [21, -6.8, 21, -16],
    [21, -16, 21, -6.8],
    [21, -25.1, 21, -16],
    [21, -16, 21, -25.1],
    [-27, 1, -27, 14.4],
    [-27, 14.4, -27, 1],
    [17.2, -1.7, 17.2, 12],
    [17.2, 12, 17.2, -1.7],
    [-14.8, -4.8, -8.4, -4.8],
    [-8.4, -4.8, -14.8, -4.8],
    [-36,-3.8,-36,10.4],
    [-36,10.4,-36,-3.8],
    [37,-6.5,37,9.1],
    [37,9.1,37,-6.5],
    [28.7,9.5,28.7,14.7],
    [28.7,14.7,28.7,9.5],
    [28.7,20.05,28.7,14.7],
    [28.7,14.7,28.7,20.05],
    // Clockhouse, customs offices and offset flights in the saffron house.
    [-13.1,-11.18,-10.56,-11.18], [-10.56,-11.18,-13.1,-11.18],
    [-10.56,-11.18,-9.43,-16.38], [-9.43,-16.38,-10.56,-11.18],
    [-9.43,-16.38,-4.25,-16.35], [-4.25,-16.35,-9.43,-16.38],
    [-9.91,-20.68,-9.43,-16.38], [-9.43,-16.38,-9.91,-20.68],
    [5.53,-13.45,11.85,-13.4], [11.85,-13.4,5.53,-13.45],
    [11.9,-10.65,11.74,-18.68], [11.74,-18.68,11.9,-10.65],
    [11.74,-18.68,15.92,-18.68], [15.92,-18.68,11.74,-18.68],
    [3.08,6.73,7.1,6.73], [7.1,6.73,3.08,6.73],
    [7.1,6.73,7.1,11.27], [7.1,11.27,7.1,6.73],
    [7.1,11.27,11.6,11.27], [11.6,11.27,7.1,11.27],
  ]) {
    const { world, p } = mk(x, z);
    try {
      for (let n = 0; n < 450; n++) {
        const pos = p.body.translation(),
          dx = ex - pos.x,
          dz = ez - pos.z,
          l = Math.hypot(dx, dz);
        if (l < 0.12) break;
        p.move(
          dx / Math.max(0.5, l),
          dz / Math.max(0.5, l),
          0,
          3,
          false,
          false,
        );
        world.step();
      }
      for (let n = 0; n < 30; n++) {
        p.move(0, 0, 0, 3, false, false);
        world.step();
      }
      const pos = p.body.translation();
      assert.ok(
        Math.hypot(pos.x - ex, pos.z - ez) < 0.31,
        JSON.stringify({ pos, ex, ez }),
      );
      assert.ok(
        Math.abs(pos.y - (qasrFloorAt(ex, ez) + 0.912)) < 0.055,
        JSON.stringify(pos),
      );
      assert.ok(p.ground);
    } finally {
      world.free();
    }
  }
});
test("two actual balcony shortcuts work with a nearby ally, not with a normal jump; stairs remain accessible", async () => {
  await R.init();
  for (const b of QASR_BOOSTS) {
    const start = { x: b.x, z: b.z, y: 0 };
    assert.ok(qasrCanBoost(start, { x: b.x + 0.6, z: b.z + 0.3, y: 0 }));
    assert.equal(qasrCanBoost(start, { ...start, x: start.x + 4 }), false);
    assert.equal(qasrCanBoost({ ...start, y: 1 }, { ...start, y: 1 }), false);
    const dx = b.landing.x - start.x,
      dz = b.landing.z - start.z,
      dl = Math.hypot(dx, dz);
    for (const boost of [false, true]) {
      const { world, p } = mk(start.x, start.z);
      let reached = false;
      try {
        for (let i = 0; i < 110; i++) {
          const pos = p.body.translation(),
            dist = Math.hypot(pos.x - b.landing.x, pos.z - b.landing.z);
          const move =
            dist > 0.15 &&
            (pos.x - start.x) * dx + (pos.z - start.z) * dz < dl * dl;
          p.move(
            move ? dx / dl : 0,
            move ? dz / dl : 0,
            0,
            4.7,
            false,
            i === 0,
            boost,
          );
          world.step();
          if (qasrFloorAt(pos.x, pos.z) > 1.95 && p.ground && pos.y > 2.83)
            reached = true;
        }
        assert.equal(
          reached,
          boost,
          b.id + " boost=" + boost + " " + JSON.stringify(p.body.translation()),
        );
      } finally {
        world.free();
      }
    }
    assert.ok(
      Number.isFinite(
        shortest(
          "ct",
          b.id === "dyers-balcony" ? "dyers-balcony" : "mail-balcony",
        ),
      ),
    );
  }
});
