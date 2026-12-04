#!/usr/bin/env node
// Spoken test of the live app. Run on the Mac (needs a real mic, speakers and `say`); see docs/probe-voice.md.
import { spawn } from "node:child_process";
import { parseArgs, buildResult, formatReport, isDone, USAGE } from "./probe-voice-lib.mjs";

let opts;
try {
  opts = parseArgs(process.argv.slice(2));
} catch (e) {
  console.error(`${e.message}\n${USAGE}`);
  process.exit(2);
}
if (opts.help) {
  console.log(USAGE);
  process.exit(0);
}

const { chromium } = await import("@playwright/test");
const browser = await chromium.launch({
  channel: "chrome",
  headless: opts.headless,
  args: ["--use-fake-ui-for-media-stream"],
});
const startedMs = Date.now();
let heard = "";
let reply = "";
let spoken = [];
try {
  const context = await browser.newContext({ permissions: ["microphone"] });
  const page = await context.newPage();
  // Record every utterance the app asks the browser to speak.
  await page.addInitScript(() => {
    window.__spoken = [];
    const orig = window.speechSynthesis.speak.bind(window.speechSynthesis);
    window.speechSynthesis.speak = (u) => {
      window.__spoken.push(u.text);
      return orig(u);
    };
  });
  await page.goto(opts.url, { waitUntil: "domcontentloaded" });
  await page.locator("[data-testid=orb]").click();
  await page.waitForTimeout(1200); // let the recognizer open before the phrase plays
  // The sandbox shell is intentional: --say-cmd is the operator's own command line.
  const say = spawn(`${opts.sayCmd} ${JSON.stringify(opts.phrase)}`, { shell: true, stdio: "inherit" });
  await new Promise((resolve) => say.on("close", resolve));
  const deadline = startedMs + opts.timeoutS * 1000;
  while (Date.now() < deadline) {
    // allow-failopen: no turn rendered yet reads as "nothing heard", which the result then fails with exit 1.
    heard = (await page.locator("[data-testid=os-head]").first().textContent({ timeout: 500 }).catch(() => "")) ?? "";
    // allow-failopen: no reply rendered yet reads as empty; the loop keeps waiting and the result fails on it.
    reply = (await page.locator("[data-testid=os-last]").first().textContent({ timeout: 500 }).catch(() => "")) ?? "";
    spoken = await page.evaluate(() => window.__spoken);
    if (isDone({ heard, reply, spoken })) break;
    await page.waitForTimeout(500);
  }
  // allow-failopen: a missing reply or a closed page leaves reply empty or keeps the last spoken list; the report shows that and the exit code still fails on nothing spoken.
  reply = (await page.locator("[data-testid=os-last]").first().textContent({ timeout: 500 }).catch(() => "")) ?? "";
  spoken = await page.evaluate(() => window.__spoken).catch(() => spoken);
} finally {
  await browser.close();
}
const out = buildResult({ heard, reply, spoken, startedMs, endedMs: Date.now() });
console.log(formatReport(out));
process.exit(out.exitCode);
