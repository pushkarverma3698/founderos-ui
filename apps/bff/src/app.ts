import { Hono } from "hono";
import { HealthSchema } from "@founderos/contract";
import { tailscaleAuth } from "./auth.js";
import { createAdapter } from "./adapters/index.js";
import type { Adapter } from "./adapters/types.js";
import { createDecisionService } from "./decisions.js";
import { briefRoutes } from "./routes/brief.js";
import { decisionRoutes } from "./routes/decisions.js";
import { eventRoutes } from "./routes/events.js";
import { ideaRoutes } from "./routes/ideas.js";
import { projectRoutes } from "./routes/projects.js";
import { mountStatic } from "./static.js";

export interface AppOptions {
  /** Logins allowed through Tailscale Serve. Undefined leaves the app open (dev, mock, e2e). */
  allowedLogins?: string[];
  /** Directory of the built web app to serve with an SPA fallback. */
  webDist?: string;
}

export function createApp(adapter: Adapter, decisions = createDecisionService(adapter), opts: AppOptions = {}): Hono {
  const app = new Hono();
  if (opts.allowedLogins) app.use("*", tailscaleAuth(opts.allowedLogins));
  const deps = { adapter, decisions };
  app.get("/api/health", (c) => c.json(HealthSchema.parse({ ok: true })));
  for (const mount of [briefRoutes, decisionRoutes, projectRoutes, ideaRoutes, eventRoutes]) app.route("/", mount(deps));
  if (opts.webDist) mountStatic(app, opts.webDist);
  return app;
}

export const app = createApp(createAdapter(process.env.ADAPTER));
