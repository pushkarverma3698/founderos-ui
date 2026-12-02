import { Hono } from "hono";
import { DriveSummarySchema, driveSummary, TripListSchema, TripSchema } from "@founderos/contract";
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
  const waiting = async (): Promise<number> => (await deps.decisions.list()).filter((d) => d.status === "waiting").length;
  r.get("/api/trips/:id/summary", async (c) => {
    const user = userOf(c.req.header("Tailscale-User-Login"));
    const trip = trips.list(user).trips.find((t) => t.id === c.req.param("id"));
    if (!trip) return c.json({ error: "no such trip" }, 404);
    return c.json(DriveSummarySchema.parse({ tripId: trip.id, text: driveSummary(deps.journal.list(user), trip, await waiting()) }));
  });
  /** The web Drive has no phone trip: it asks for everything since the drive page opened. */
  r.get("/api/drive/summary", async (c) => {
    const since = c.req.query("since") ?? "";
    if (Number.isNaN(Date.parse(since))) return c.json({ error: "since must be an ISO timestamp" }, 400);
    const user = userOf(c.req.header("Tailscale-User-Login"));
    return c.json(DriveSummarySchema.parse({ tripId: "web", text: driveSummary(deps.journal.list(user), { startedAt: since }, await waiting()) }));
  });
  return r;
}
