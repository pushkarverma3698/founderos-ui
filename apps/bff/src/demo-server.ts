import { serve } from "@hono/node-server";
import { assertMockAdapter, createDemoApp } from "./demo.js";

// Second process for the public /demo. Mock data only, no auth, no data dir, no analytics.
assertMockAdapter(process.env.ADAPTER);
const port = Number(process.env.PORT ?? 8791);
const host = process.env.HOST || undefined;
const { app } = createDemoApp({ webDist: process.env.WEB_DIST || undefined });
serve({ fetch: app.fetch, port, hostname: host }, () => {
  console.log(`demo bff listening on ${host ?? "all interfaces"}:${port}`);
});
