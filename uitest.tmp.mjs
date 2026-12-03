// Drives the deployed founderos-ui through an SSH tunnel on :18790, phone viewport.
// LOGIN env = the allowed Tailscale login (never printed). OUT env = screenshot dir.
// Usage: node uitest.mjs "question 1" "question 2" ...
import { chromium } from "@playwright/test";

const base = "http://localhost:18790";
const out = process.env.OUT;
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 412, height: 915 },
  deviceScaleFactor: 2,
  extraHTTPHeaders: { "Tailscale-User-Login": process.env.LOGIN },
});
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(base + "/");
await page.waitForSelector('[data-testid="headline"]');
await page.waitForTimeout(3000);
console.log("headline:", await page.textContent('[data-testid="headline"]'));
const chip = await page.locator("header").innerText().catch(() => "");
console.log("header:", chip.replace(/\s+/g, " ").slice(0, 120));
await page.screenshot({ path: `${out}/0-home.png` });

let i = 1;
for (const q of process.argv.slice(2)) {
  const before = await page.locator('[data-testid="os-last"]').textContent().catch(() => null);
  const t0 = Date.now();
  await page.fill('[data-testid="say-input"]', q);
  await page.click('[data-testid="say-send"]');
  await page.waitForFunction(
    (prev) => { const el = document.querySelector('[data-testid="os-last"]'); return el && el.textContent && el.textContent !== prev; },
    before, { timeout: 120000 },
  ).catch(() => {});
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const reply = await page.locator('[data-testid="os-last"]').textContent().catch(() => "(none)");
  await page.waitForTimeout(1500);
  const card = await page.locator('[data-testid="confirm-card"]').innerText().catch(() => "");
  console.log(`\nQ${i}: ${q}\n  ${secs}s\n  A: ${reply}${card ? `\n  card: ${card.replace(/\s+/g, " ").slice(0, 200)}` : ""}`);
  await page.screenshot({ path: `${out}/${i}-reply.png` });
  i++;
}

const d0 = Date.now();
await page.goto(base + "/decide");
await page.waitForSelector('[data-testid="question"]', { timeout: 20000 }).catch(() => {});
console.log(`\n/decide question after ${((Date.now() - d0) / 1000).toFixed(1)}s`);
console.log("\n/decide:", (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 600));
await page.screenshot({ path: `${out}/9-needs.png`, fullPage: true });
console.log("\nconsole errors:", errors.length ? errors : "none");
await browser.close();
