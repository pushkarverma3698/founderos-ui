import { serve } from "@hono/node-server";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { realExec } from "./adapters/live/exec.js";
import { claudeBin, createClaudeAsk, realLaunch } from "./ask/claude.js";
import { createAdapter } from "./adapters/index.js";
import { createApp } from "./app.js";
import { parseLogins } from "./auth.js";
import { createMetricsStore, startMetricsPoll } from "./metrics.js";
import { createSeenStore } from "./seen.js";
import { createJournalStore } from "./journal.js";
import { createTripStore } from "./trips.js";
import { createPushRouter } from "./push/router.js";
import { createWebPushSender, type PushSender } from "./push/sender.js";
import { createSubscriptionStore } from "./push/subscribe.js";
import { claudeNotify } from "./push/telegram.js";
import { loadVapid } from "./push/vapid.js";

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST || undefined;
const dataDir = process.env.DATA_DIR ?? ".data";
const adapter = createAdapter(process.env.ADAPTER);
const vapid = loadVapid(process.env);
let sender: PushSender | undefined;
if (vapid) {
  try {
    sender = createWebPushSender(vapid);
  } catch (err) {
    // allow-failopen: a malformed VAPID key turns push off (the Telegram fallback still runs), it must not stop the BFF
    console.error(`push: VAPID keys rejected, push is off: ${String(err)}`);
  }
} else {
  console.log("push: off (set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT to turn it on)");
}
const subs = createSubscriptionStore(join(dataDir, "push-subs.json"));
const router = createPushRouter({ sender, subs, // The mock adapter (dev, e2e) never messages Telegram.
  telegram: process.env.ADAPTER === "live" ? claudeNotify : async () => {}, file: join(dataDir, "push-log.json"),
  appBaseUrl: process.env.APP_BASE_URL });
// Only the live adapter feeds the router: starting a mock subscription would also start the mock event clock.
if (process.env.ADAPTER === "live") router.start(adapter);
// One store for the poll and the HTTP routes, so a decision seen by both counts once.
const metrics = createMetricsStore(join(dataDir, "metrics.json"));
if (process.env.ADAPTER === "live") startMetricsPoll(adapter, metrics);
const app = createApp(adapter, undefined, {
  ask: process.env.ADAPTER === "live" ? createClaudeAsk({ exec: realExec, launch: realLaunch, notify: claudeNotify, bin: claudeBin(process.env, existsSync) }) : undefined,
  push: { publicKey: sender ? vapid?.publicKey : undefined, subs, router },
  // AUTH=tailscale enforces the Tailscale-User-Login header; an empty ALLOWED_LOGINS denies everyone.
  allowedLogins: process.env.AUTH === "tailscale" ? parseLogins(process.env.ALLOWED_LOGINS) : undefined,
  webDist: process.env.WEB_DIST || undefined,
  metrics,
  seen: createSeenStore(join(dataDir, "seen.json")),
  trips: createTripStore(process.env.TRIPS_FILE || join(dataDir, "trips.json")),
  journal: createJournalStore(process.env.JOURNAL_FILE || join(dataDir, "journal.json")),
});
serve({ fetch: app.fetch, port, hostname: host }, () => {
  console.log(`bff listening on ${host ?? "all interfaces"}:${port}`);
});
