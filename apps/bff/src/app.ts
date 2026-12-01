import { Hono } from "hono";
import { HealthSchema } from "@founderos/contract";
import { createAdapter } from "./adapters/index.js";
import type { Adapter } from "./adapters/types.js";
import { createDecisionService } from "./decisions.js";
import { briefRoutes } from "./routes/brief.js";
import { decisionRoutes } from "./routes/decisions.js";
import { eventRoutes } from "./routes/events.js";
import { ideaRoutes } from "./routes/ideas.js";
import { projectRoutes } from "./routes/projects.js";

export function createApp(adapter: Adapter, decisions = createDecisionService(adapter)): Hono {
  const app = new Hono();
  const deps = { adapter, decisions };
  app.get("/api/health", (c) => c.json(HealthSchema.parse({ ok: true })));
  for (const mount of [briefRoutes, decisionRoutes, projectRoutes, ideaRoutes, eventRoutes]) app.route("/", mount(deps));
  return app;
}

export const app = createApp(createAdapter(process.env.ADAPTER));
