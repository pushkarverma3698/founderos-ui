import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { createAdapter } from "./adapters/index.js";
import { parseLogins } from "./auth.js";

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST || undefined;
const app = createApp(createAdapter(process.env.ADAPTER), undefined, {
  // AUTH=tailscale enforces the Tailscale-User-Login header; an empty ALLOWED_LOGINS denies everyone.
  allowedLogins: process.env.AUTH === "tailscale" ? parseLogins(process.env.ALLOWED_LOGINS) : undefined,
  webDist: process.env.WEB_DIST || undefined,
});
serve({ fetch: app.fetch, port, hostname: host }, () => {
  console.log(`bff listening on ${host ?? "all interfaces"}:${port}`);
});
