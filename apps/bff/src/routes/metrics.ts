import { Hono } from "hono";
import { MetricsSchema } from "@founderos/contract";
import { computeMetrics } from "../metrics.js";
import type { Deps } from "./deps.js";

export function metricsRoutes({ adapter, metrics }: Deps): Hono {
  const r = new Hono();
  r.get("/api/metrics", async (c) => {
    await adapter.listDecisions(); // a poll is what notices answers given in the terminal or Telegram
    return c.json(MetricsSchema.parse(computeMetrics(metrics.snapshot(), Date.now())));
  });
  return r;
}
