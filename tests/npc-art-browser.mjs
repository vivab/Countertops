import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const output = process.env.CAPTURES || "/tmp/ct08-npc-art";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/tmp/chromium",
  args: [
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "--no-sandbox",
  ],
});
try {
  for (const [label, base] of process.env.BOTH === "1"
    ? [
        ["before", "http://127.0.0.1:4183/Countertops/"],
        ["after", "http://127.0.0.1:4182/Countertops/"],
      ]
    : [["after", process.env.URL || "http://127.0.0.1:4182/Countertops/"]]) {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      deviceScaleFactor: 1,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.status() + " " + r.url());
    });
    await page.addInitScript(() => {
      localStorage.setItem("ct.quality", "Средняя");
      localStorage.setItem("ct.touch", "true");
      let q = [],
        t,
        id = 0;
      window.requestAnimationFrame = (f) => {
        q.push(f);
        return ++id;
      };
      let skip = false;
      for (const name of [
        "drawElements",
        "drawArrays",
        "drawElementsInstanced",
        "drawArraysInstanced",
      ]) {
        const original = WebGL2RenderingContext.prototype[name];
        WebGL2RenderingContext.prototype[name] = function (...args) {
          if (!skip) original.apply(this, args);
        };
      }
      window.qaTick = (n) => {
        t ??= performance.now();
        for (let i = 0; i < n; i++) {
          skip = i < n - 1;
          t += 33.33;
          const batch = q;
          q = [];
          batch.forEach((f) => f(t));
        }
        skip = false;
      };
    });
    await page.goto(base + "?mode=training&team=ct", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#loading", {
      state: "detached",
      timeout: 90000,
    });
    const tick = (n) => page.evaluate((n) => window.qaTick(n), n);
    await tick(8);
    await page.keyboard.down("w");
    await tick(56);
    await page.keyboard.up("w");
    await tick(8);
    await page.screenshot({ path: output + "/" + label + "-training.png" });
    await page.goto(base + "?mode=tdm&team=ct", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#loading", {
      state: "detached",
      timeout: 90000,
    });
    await tick(24);
    await page.screenshot({ path: output + "/" + label + "-tdm.png" });
    await tick(32);
    await page.screenshot({ path: output + "/" + label + "-tdm-motion.png" });
    assert.equal(await page.locator("#loading").count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
