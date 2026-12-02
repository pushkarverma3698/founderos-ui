import { Hono } from "hono";
import { AnswerBodySchema, DecisionListSchema } from "@founderos/contract";
import { answer, later, takeDefault, undo } from "../commands/decisions.js";
import type { Out } from "../commands/types.js";
import type { Deps } from "./deps.js";

export function decisionRoutes(deps: Deps): Hono {
  const r = new Hono();
  const reply = (c: { json: (b: unknown, s?: 200 | 404 | 409 | 410 | 400 | 403 | 501) => Response }, o: Out): Response =>
    o.ok ? c.json(o.data) : c.json({ error: o.error }, o.status);

  /** Idempotency-Key from the offline queue: a resent answer replays the first outcome and writes nothing. */
  const keyOf = (c: { req: { header: (n: string) => string | undefined } }) => c.req.header("idempotency-key")?.slice(0, 128) || undefined;

  r.get("/api/decisions", async (c) => c.json(DecisionListSchema.parse({ decisions: await deps.decisions.list() })));
  r.post("/api/decisions/:id/default", async (c) => reply(c, await takeDefault(deps, { decisionId: c.req.param("id"), key: keyOf(c) })));
  r.post("/api/decisions/:id/later", async (c) => reply(c, await later(deps, { decisionId: c.req.param("id"), key: keyOf(c) })));
  r.post("/api/decisions/:id/undo", async (c) => reply(c, await undo(deps, { decisionId: c.req.param("id") })));
  r.post("/api/decisions/:id/answer", async (c) => {
    const body = AnswerBodySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {text}" }, 400);
    return reply(c, await answer(deps, { decisionId: c.req.param("id"), text: body.data.text, key: keyOf(c) }));
  });
  return r;
}
