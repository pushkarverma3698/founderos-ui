import { Hono } from "hono";
import { TripListSchema, TripSchema } from "@founderos/contract";
import { userOf } from "./brief.js";
import type { Deps } from "./deps.js";

/** The phone posts a drive; the web app reads the list and the last park spot. Auth is the app-wide Tailscale check. */
export function tripRoutes(deps: Deps): Hono {
  const { trips } = deps;
  const r = new Hono();
  r.post("/api/trips", async (c) => {
    const body = TripSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {id, startedAt, start?, endedAt?, end?}" }, 400);
    if (body.data.endedAt && Date.parse(body.data.endedAt) < Date.parse(body.data.startedAt)) return c.json({ error: "endedAt is before startedAt" }, 400);
    trips.upsert(userOf(c.req.header("Tailscale-User-Login")), body.data);
    return c.json({ ok: true }, 201);
  });
  r.get("/api/trips", (c) => c.json(TripListSchema.parse(trips.list(userOf(c.req.header("Tailscale-User-Login"))))));
  return r;
}
