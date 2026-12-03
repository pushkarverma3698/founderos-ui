import { Hono } from "hono";
import { AutoRequestSchema, AutoResultSchema } from "@founderos/contract";
import { listNeeds, takeAuto } from "../needs.js";
import type { Deps } from "./deps.js";

export function needsRoutes(deps: Deps): Hono {
  const r = new Hono();
  r.get("/api/needs", async (c) => c.json(await listNeeds(deps)));
  /** The batch he did not hold: takes those defaults. Only ids that are still auto run; money, sends and the rest are skipped. */
  r.post("/api/needs/auto", async (c) => {
    const req = AutoRequestSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!req.success) return c.json({ error: "body must be {ids: string[]}" }, 400);
    return c.json(AutoResultSchema.parse(await takeAuto(deps, req.data.ids)));
  });
  return r;
}
