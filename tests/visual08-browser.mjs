import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
// Actual production entry point. Deterministic check frames while assets load;
// no game positions, bot state or rendering styles are mocked.
const base = new URL(
  process.env.QASR_URL || "http://127.0.0.1:4180/Countertops/",
);
const out = process.env.CAPTURES || "/tmp/ct08-visual";
const modes = (process.env.MODES || "training,match,tdm").split(",");
const sizes = (process.env.SIZES || "844x390,568x320")
  .split(",")
  .map((s) => s.split("x").map(Number));
const quality = process.env.QUALITY || "Средняя";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/tmp/chromium",
  args: [
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "--no-sandbox",
  ],
});
await mkdir(out, { recursive: true });
const results = [];
try {
  for (const [width, height] of sizes)
    for (const mode of modes) {
      const page = await browser.newPage({
        isMobile: true,
        hasTouch: true,
        viewport: { width, height },
        deviceScaleFactor: 1,
      });
      const errors = [],
        failed = [],
        external = [],
        assets = new Set();
      page.on("pageerror", (err) => errors.push(String(err)));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      page.on("requestfailed", (r) =>
        failed.push([r.url(), r.failure()?.errorText]),
      );
      page.on("request", (r) => {
        if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== base.origin)
          external.push(r.url());
      });
      page.on("response", (r) => {
        if (/third-party\/environment|kit\.glb/.test(r.url())) {
          if (r.status() >= 400) failed.push([r.url(), r.status()]);
          else assets.add(new URL(r.url()).pathname);
        }
      });
      await page.addInitScript((q) => {
        localStorage.setItem("ct.quality", q);
        localStorage.setItem("ct.touch", "true");
        let clock,
          queue = [],
          id = 0;
        const cancelled = new Set();
        window.visualContexts = new Set();
        window.visualDraws = 0;
        window.visualFast = false;
        for (const k of [
          "drawElements",
          "drawArrays",
          "drawElementsInstanced",
          "drawArraysInstanced",
        ]) {
          const native = WebGL2RenderingContext.prototype[k];
          WebGL2RenderingContext.prototype[k] = function (...args) {
            window.visualContexts.add(this);
            if (!window.visualFast) {
              window.visualDraws++;
              return native.apply(this, args);
            }
          };
        }
        window.requestAnimationFrame = (fn) => {
          queue.push([++id, fn]);
          return id;
        };
        window.cancelAnimationFrame = (i) => cancelled.add(i);
        window.visualTick = (n, fast = false) => {
          clock ??= performance.now();
          window.visualFast = fast;
          window.visualDraws = 0;
          try {
            for (let i = 0; i < n; i++) {
              clock += 100;
              const old = queue;
              queue = [];
              for (const [id, fn] of old) if (!cancelled.delete(id)) fn(clock);
            }
          } finally {
            window.visualFast = false;
          }
        };
      }, quality);
      const url = new URL(base);
      url.searchParams.set("mode", mode);
      url.searchParams.set("team", "ct");
      await page.goto(url.href);
      await page
        .locator("#loading")
        .waitFor({ state: "detached", timeout: 90000 });
      await page
        .waitForLoadState("networkidle", { timeout: 15000 })
        .catch(() => {});
      await page.evaluate(() => window.visualTick(2));
      await page
        .waitForLoadState("networkidle", { timeout: 15000 })
        .catch(() => {});
      await page.evaluate(() => window.visualTick(1));
      await page.screenshot({
        path: `${out}/${mode}-${width}x${height}-start.png`,
      });
      // Read only player UI; movement test uses the real held key with game loop.
      assert.equal(await page.locator("#game").isVisible(), true);
      assert.ok((await page.locator("#rounds").textContent())?.trim());
      const before = await page.locator("#game").screenshot();
      await page.keyboard.down("KeyW");
      await page.evaluate(() => window.visualTick(12, true));
      await page.keyboard.up("KeyW");
      await page.evaluate(() => window.visualTick(1));
      const after = await page.locator("#game").screenshot();
      assert.notDeepEqual(
        before,
        after,
        `${mode} movement produces a different actual scene`,
      );
      await page.screenshot({
        path: `${out}/${mode}-${width}x${height}-move.png`,
      });
      if (mode === "match") {
        await page.locator("#buy-button").tap();
        assert.equal(await page.locator("#qasr-buy").isVisible(), true);
        await page.screenshot({ path: `${out}/shop-${width}x${height}.png` });
      }
      const webgl = await page.evaluate(() => ({
        draws: window.visualDraws,
        errors: [...window.visualContexts].map((gl) => gl.getError()),
      }));
      assert.ok(webgl.draws > 0);
      assert.ok(webgl.errors.every((n) => n === 0));
      assert.deepEqual(errors, []);
      assert.deepEqual(failed, []);
      assert.deepEqual(external, []);
      results.push({
        mode,
        width,
        height,
        quality,
        assets: [...assets],
        webgl,
        errors,
        failed,
        external,
      });
      console.log("PASS", mode, width, height, "assets", assets.size);
      await page.close();
    }
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify(results, null, 2));
  await browser.close();
}
