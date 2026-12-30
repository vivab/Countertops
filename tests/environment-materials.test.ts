import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

test("all six local PBR texture pairs are small, valid WebP files with attribution", () => {
  const dir = join(process.cwd(), "public/third-party/environment");
  const kinds = ["stone", "plaster", "sand", "paving", "wood", "cloth"];
  const credits = readFileSync(join(dir, "CREDITS.md"), "utf8");
  assert.match(credits, /CC0 1\.0/);
  assert.equal(
    readdirSync(dir).filter((name) => name.endsWith(".webp")).length,
    12,
  );
  let bytes = 0;
  for (const kind of kinds)
    for (const role of ["color", "normal"]) {
      const path = join(dir, `${kind}-${role}.webp`);
      const b = readFileSync(path);
      assert.equal(b.toString("ascii", 0, 4), "RIFF");
      assert.equal(b.toString("ascii", 8, 12), "WEBP");
      assert.ok(
        statSync(path).size < 160_000,
        `${kind} ${role} exceeds mobile transfer budget`,
      );
      bytes += b.length;
    }
  assert.ok(bytes < 750_000, `total PBR texture budget: ${bytes}`);
});
