import { Hono } from "hono";
import { BriefSchema } from "@founderos/contract";
import type { Deps } from "./deps.js";

const DAY_MS = 24 * 60 * 60_000;

export function briefRoutes({ adapter }: Deps): Hono {
  const r = new Hono();
  r.get("/api/brief", async (c) => {
    const raw = c.req.query("since");
    const since = raw === undefined ? new Date(Date.now() - DAY_MS) : new Date(raw);
    if (Number.isNaN(since.getTime())) return c.json({ error: "since must be an ISO timestamp" }, 400);
    return c.json(BriefSchema.parse(await adapter.getBrief(since)));
  });
  return r;
}
