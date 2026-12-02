import { serve } from "@hono/node-server";
import { join } from "node:path";
import { createAdapter } from "./adapters/index.js";
import { createApp } from "./app.js";
import { parseLogins } from "./auth.js";
import { createMetricsStore } from "./metrics.js";
import { createSeenStore } from "./seen.js";

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST || undefined;
const dataDir = process.env.DATA_DIR ?? ".data";
const app = createApp(createAdapter(process.env.ADAPTER), undefined, {
  // AUTH=tailscale enforces the Tailscale-User-Login header; an empty ALLOWED_LOGINS denies everyone.
  allowedLogins: process.env.AUTH === "tailscale" ? parseLogins(process.env.ALLOWED_LOGINS) : undefined,
  webDist: process.env.WEB_DIST || undefined,
  metrics: createMetricsStore(join(dataDir, "metrics.json")),
  seen: createSeenStore(join(dataDir, "seen.json")),
});
serve({ fetch: app.fetch, port, hostname: host }, () => {
  console.log(`bff listening on ${host ?? "all interfaces"}:${port}`);
});
