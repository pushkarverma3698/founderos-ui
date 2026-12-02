import { Hono } from "hono";
import { PushKeySchema, PushOpenedBodySchema, PushSubscriptionSchema } from "@founderos/contract";
import type { PushRouter } from "../push/router.js";
import type { SubscriptionStore } from "../push/subscribe.js";

export type PushDeps = { publicKey?: string; subs: SubscriptionStore; router: PushRouter };

export function pushRoutes({ publicKey, subs, router }: PushDeps): Hono {
  const r = new Hono();
  r.get("/api/push/key", (c) => c.json(PushKeySchema.parse(publicKey ? { enabled: true, publicKey } : { enabled: false })));
  r.post("/api/push/subscribe", async (c) => {
    if (!publicKey) return c.json({ error: "push is off: no VAPID keys" }, 503);
    const body = PushSubscriptionSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success || !body.data.endpoint.startsWith("https://")) return c.json({ error: "body must be a https push subscription" }, 400);
    subs.add(body.data);
    return c.json({ ok: true });
  });
  r.post("/api/push/unsubscribe", async (c) => {
    const body = await c.req.json().catch(() => undefined);
    const endpoint = (body as { endpoint?: unknown } | undefined)?.endpoint;
    if (typeof endpoint !== "string") return c.json({ error: "body must be {endpoint}" }, 400);
    subs.remove(endpoint);
    return c.json({ ok: true });
  });
  r.post("/api/push/opened", async (c) => {
    const body = PushOpenedBodySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {ids}" }, 400);
    router.opened(body.data.ids);
    return c.json({ ok: true });
  });
  return r;
}
