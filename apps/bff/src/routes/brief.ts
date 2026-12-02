import { Hono } from "hono";
import { BriefSchema, MarkSeenBodySchema, SeenSchema } from "@founderos/contract";
import { withText } from "../brief.js";
import type { Deps } from "./deps.js";

const DAY_MS = 24 * 60 * 60_000;

/** Tailscale Serve names the user; with no header (dev, mock, e2e) there is one local user. */
const userOf = (header: string | undefined): string => header?.trim().toLowerCase() || "local";

export function briefRoutes({ adapter, seen }: Deps): Hono {
  const r = new Hono();
  r.get("/api/brief", async (c) => {
    const raw = c.req.query("since") ?? seen.get(userOf(c.req.header("Tailscale-User-Login")));
    const since = raw === undefined ? new Date(Date.now() - DAY_MS) : new Date(raw);
    if (Number.isNaN(since.getTime())) return c.json({ error: "since must be an ISO timestamp" }, 400);
    return c.json(BriefSchema.parse(withText(await adapter.getBrief(since))));
  });
  r.post("/api/brief/seen", async (c) => {
    const body = MarkSeenBodySchema.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) return c.json({ error: "body must be {at?: ISO timestamp}" }, 400);
    const user = userOf(c.req.header("Tailscale-User-Login"));
    const now = Date.now();
    const at = new Date(Math.min(now, body.data.at ? Date.parse(body.data.at) : now));
    const prev = seen.get(user);
    // Never move "since" backwards.
    const since = prev && Date.parse(prev) > at.getTime() ? prev : at.toISOString();
    seen.set(user, since);
    return c.json(SeenSchema.parse({ since }));
  });
  return r;
}
