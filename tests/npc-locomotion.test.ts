import { test, before } from "node:test";
import assert from "node:assert/strict";
import { NpcLocomotion } from "../src/npc-locomotion";
import { Actor } from "../src/actors";
import R from "@dimforge/rapier3d-compat";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readFileSync } from "node:fs";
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
const dt = 1 / 60;
const flat = () => 0;
const stepFloor = (x: number, z: number) =>
  Math.min(0.6, Math.max(0, Math.floor(z / 0.8) * 0.2));

test("distance-driven walk alternates world-locked support and lifted swing; stopping settles naturally", () => {
  const move = new NpcLocomotion(),
    root = { x: 0, y: 0, z: 0 };
  let previous = move.sample(root, 0, 0, dt, flat).feet.map((f) => ({ ...f }));
  let locks = 0,
    lifts = 0,
    steps = [0, 0];
  for (let i = 0; i < 420; i++) {
    root.z += (i < 240 ? 2.45 : 0) * dt;
    const frame = move.sample(root, 0, 0, dt, flat);
    assert.ok(frame.feet.some((f) => f.planted));
    for (const [j, foot] of frame.feet.entries()) {
      if (foot.planted && previous[j].planted) {
        assert.deepEqual(
          foot,
          previous[j],
          "opposite moving leg must not drag the contact foot",
        );
        locks++;
      }
      if (!foot.planted && foot.y > 0.135) lifts++;
      if (foot.planted && !previous[j].planted) steps[j]++;
      assert.ok(
        Math.hypot(foot.x - root.x, foot.z - root.z) < 0.7,
        "unreachable stride",
      );
    }
    previous = frame.feet.map((f) => ({ ...f }));
    if (i > 360)
      assert.ok(
        frame.feet.every((f) => f.planted),
        "still marching after stopping",
      );
  }
  assert.ok(locks > 450 && lifts > 90);
  assert.ok(steps.every((n) => n > 6) && Math.abs(steps[0] - steps[1]) <= 2);
});

const sole = (a: Actor, prefix: string) => {
  let min = Infinity;
  const p = new T.Vector3();
  a.node(prefix + "Boot").traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const attr = o.geometry.attributes.position;
    for (let i = 0; i < attr.count; i++)
      min = Math.min(
        min,
        p.fromBufferAttribute(attr, i).applyMatrix4(o.matrixWorld).y,
      );
  });
  return min;
};
test("real avatar boot pivots follow world contacts through gait, a corner, steps, and crouch", () => {
  for (const ct of [true, false]) {
    const world = new R.World({ x: 0, y: -9.81, z: 0 });
    try {
      const a = new Actor(make, new T.Scene(), world, ct, 0, 0);
      a.enableBodyCollision();
      const root = a.model.position;
      let stanceChecks = 0,
        maxError = 0,
        maxHipStep = 0,
        groundError = 0;
      let lastHip: number | null = null;
      let startY = 0,
        endY = 0;
      for (let i = 0; i < 540; i++) {
        const yaw =
          i < 100
            ? 0
            : i < 160
              ? (((i - 100) / 60) * Math.PI) / 2
              : Math.PI / 2;
        if (i < 220) {
          root.x += Math.sin(yaw) * 2.35 * dt;
          root.z += Math.cos(yaw) * 2.35 * dt;
        }
        root.y = stepFloor(root.x, root.z);
        a.model.rotation.y = yaw;
        const duck = i < 390 ? 0 : Math.min(1, (i - 390) / 60);
        const pose = a.locomote(i * dt, dt, duck, false, 0, stepFloor)!;
        const hip = a.node("hips").getWorldPosition(new T.Vector3()).y;
        if (lastHip !== null)
          maxHipStep = Math.max(maxHipStep, Math.abs(hip - lastHip));
        lastHip = hip;
        if (i === 380) startY = hip;
        if (i === 539) endY = hip;
        for (const [j, f] of pose.feet.entries()) {
          const boot = a
            .node(j === 0 ? "LBoot" : "RBoot")
            .getWorldPosition(new T.Vector3());
          if (f.planted) {
            stanceChecks++;
            maxError = Math.max(
              maxError,
              Math.hypot(boot.x - f.x, boot.z - f.z),
            );
            groundError = Math.max(
              groundError,
              Math.abs(sole(a, j === 0 ? "L" : "R") - (f.y - 0.1)),
            );
          }
          assert.ok([boot.x, boot.y, boot.z].every(Number.isFinite));
        }
      }
      console.log({
        ct,
        stanceChecks,
        maxError,
        maxHipStep,
        groundError,
        crouchDrop: startY - endY,
      });
      assert.ok(stanceChecks > 720);
      assert.ok(maxError < 0.035, "stance contact sliding: " + maxError);
      assert.ok(
        groundError < 0.028,
        "unsupported/contact clipping: " + groundError,
      );
      assert.ok(maxHipStep < 0.14, "pelvis snapped: " + maxHipStep);
      assert.ok(startY - endY > 0.22, "crouch not visible");
      // Falling from the new runtime pose retains the existing ragdoll graph.
      a.damage(
        a.parts.find((p) => p.node.name === "spine")!,
        200,
        new T.Vector3(1, 0, 0),
      );
      assert.equal(world.bodies.len(), 11);
      assert.equal(world.impulseJoints.len(), 10);
      for (let i = 0; i < 240; i++) {
        world.step();
        a.follow();
      }
      a.reset();
      world.step();
      assert.equal(world.bodies.len(), 0);
      assert.equal(world.impulseJoints.len(), 0);
    } finally {
      world.free();
    }
  }
});

test("nine live route-following avatars retain contacts through map traffic and stair changes", async () => {
  const { QasrBots } = await import("../src/qasr-bots");
  const { QASR_SPAWNS } = await import("../src/qasr-layout");
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const bots = new QasrBots(make, new T.Scene(), world);
  try {
    bots.reset(0, 1);
    let checked = 0,
      maxError = 0,
      maxHipChange = 0;
    const v = new T.Vector3();
    for (const bot of bots.bots) {
      const actor = bot.actor,
        original = actor.locomote.bind(actor);
      let last: number | undefined;
      actor.locomote = (...args: Parameters<Actor["locomote"]>) => {
        const pose = original(...args);
        if (!pose) return;
        const hip = actor.node("hips").getWorldPosition(v).y;
        if (last !== undefined)
          maxHipChange = Math.max(maxHipChange, Math.abs(hip - last));
        last = hip;
        for (const [i, foot] of pose.feet.entries()) {
          if (!foot.planted) continue;
          const at = actor.node(i ? "RBoot" : "LBoot").getWorldPosition(v);
          maxError = Math.max(
            maxError,
            Math.hypot(at.x - foot.x, at.y - foot.y, at.z - foot.z),
          );
          checked++;
        }
        return pose;
      };
    }
    const player = {
      team: 0 as const,
      alive: false,
      position: QASR_SPAWNS.ct[0],
      onTag: () => {},
    };
    // Isolate a minute of real route-following from eliminations. Positions,
    // paths, teammate avoidance, animation and virtual collision all stay live.
    const goal = {
      mode: "tdm" as const,
      phase: "live" as const,
      round: 1,
      objective: null,
      blocksSight: () => true,
    };
    for (let i = 0; i < 3600; i++) bots.update(dt, player, goal);
    assert.ok(checked > 28000);
    assert.ok(maxError < 0.02, "stance IK drift: " + maxError);
    assert.ok(
      maxHipChange < 0.135,
      "route transition snapped: " + maxHipChange,
    );
  } finally {
    bots.dispose();
    world.free();
  }
});
