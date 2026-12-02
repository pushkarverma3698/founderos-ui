import { Hono } from "hono";
import { MarkSeenBodySchema, SeenSchema } from "@founderos/contract";
import { brief } from "../commands/reads.js";
import type { Deps } from "./deps.js";

/** Tailscale Serve names the user; with no header (dev, mock, e2e) there is one local user. */
export const userOf = (header: string | undefined): string => header?.trim().toLowerCase() || "local";

export function briefRoutes(deps: Deps): Hono {
  const { seen } = deps;
  const r = new Hono();
  r.get("/api/brief", async (c) => {
    const raw = c.req.query("since") ?? seen.get(userOf(c.req.header("Tailscale-User-Login")));
    const since = raw === undefined ? undefined : new Date(raw);
    if (since && Number.isNaN(since.getTime())) return c.json({ error: "since must be an ISO timestamp" }, 400);
    const out = await brief(deps, { since });
    return out.ok ? c.json(out.data) : c.json({ error: out.error }, 400);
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
