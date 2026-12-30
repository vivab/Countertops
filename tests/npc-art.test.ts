import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { actor } from "../tools/actor";

test("original revised humanoid geometry retains rig joints and places tailored uniforms on both teams", () => {
  for (const ct of [true, false]) {
    const body = new T.Group();
    actor(body, ct);
    body.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(body);
    assert.ok(b.max.y > 174 && b.max.y < 190);
    assert.ok(Math.abs(b.min.y) < 0.02);
    const materials = new Set<string>();
    let totalTriangles = 0;
    body.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      materials.add(o.material.name);
      const g = o.geometry;
      totalTriangles += (g.index?.count || g.attributes.position.count) / 3;
      for (const field of ["position", "normal", "uv"])
        assert.ok(
          Array.from(g.getAttribute(field).array).every(Number.isFinite),
        );
    });
    for (const part of [
      "hips",
      "spine",
      "head",
      "LThigh",
      "RThigh",
      "LShin",
      "RShin",
      "LArm",
      "RArm",
      "LFore",
      "RFore",
      "LBoot",
      "RBoot",
    ])
      assert.ok(body.getObjectByName(part), part);
    const team = ct ? "ct" : "t";
    for (const uniform of ["trousers", "jacket", "carrier"])
      assert.ok(materials.has("npc-" + uniform + "-" + team));
    assert.ok(
      totalTriangles < 60000,
      "NPC art triangle budget: " + totalTriangles,
    );
    const head = new T.Box3().setFromObject(body.getObjectByName("head")!);
    assert.ok(head.max.x - head.min.x < 25.5);
  }
});
