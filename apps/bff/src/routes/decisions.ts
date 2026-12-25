import { Hono } from "hono";
import { AnswerBodySchema, CantBodySchema, DecisionListSchema } from "@founderos/contract";
import { answer, cant, done, later, takeDefault, undo } from "../commands/decisions.js";
import { record } from "../journal.js";
import { userOf } from "./brief.js";
import type { Out } from "../commands/types.js";
import type { Deps } from "./deps.js";

export function decisionRoutes(deps: Deps): Hono {
  const r = new Hono();
  const reply = (c: { json: (b: unknown, s?: 200 | 404 | 409 | 410 | 400 | 403 | 501) => Response }, o: Out): Response =>
    o.ok ? c.json(o.data) : c.json({ error: o.error }, o.status);

  /** Idempotency-Key from the offline queue: a resent answer replays the first outcome and writes nothing. */
  const keyOf = (c: { req: { header: (n: string) => string | undefined } }) => c.req.header("idempotency-key")?.slice(0, 128) || undefined;

  type Ctx = { req: { header: (n: string) => string | undefined; param: (n: string) => string } };
  /** The buttons and the Drive loop use these routes: a newly held choice is journalled and dropped again on undo. A replayed Idempotency-Key held nothing, so it is not journalled. */
  const journalled = (c: Ctx, id: "take-default" | "later" | "answer" | "done" | "cant", o: Out): Out => {
    if (o.ok && !o.replay) record(deps.journal, userOf(c.req.header("Tailscale-User-Login")), id, "button", { decisionId: c.req.param("id") }, Date.now());
    return o;
  };

  r.get("/api/decisions", async (c) => c.json(DecisionListSchema.parse({ decisions: await deps.decisions.list() })));
  r.post("/api/decisions/:id/default", async (c) => reply(c, journalled(c, "take-default", await takeDefault(deps, { decisionId: c.req.param("id"), key: keyOf(c) }))));
  r.post("/api/decisions/:id/later", async (c) => reply(c, journalled(c, "later", await later(deps, { decisionId: c.req.param("id"), key: keyOf(c) }))));
  r.post("/api/decisions/:id/done", async (c) => reply(c, journalled(c, "done", await done(deps, { decisionId: c.req.param("id"), key: keyOf(c) }))));
  r.post("/api/decisions/:id/cant", async (c) => {
    const body = CantBodySchema.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) return c.json({ error: "body must be {text?}" }, 400);
    return reply(c, journalled(c, "cant", await cant(deps, { decisionId: c.req.param("id"), text: body.data.text, key: keyOf(c) })));
  });
  r.post("/api/decisions/:id/undo", async (c) => {
    const out = await undo(deps, { decisionId: c.req.param("id") });
    if (out.ok) deps.journal.undo(userOf(c.req.header("Tailscale-User-Login")), c.req.param("id"));
    return reply(c, out);
  });
  r.post("/api/decisions/:id/answer", async (c) => {
    const body = AnswerBodySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {text}" }, 400);
    return reply(c, journalled(c, "answer", await answer(deps, { decisionId: c.req.param("id"), text: body.data.text, key: keyOf(c) })));
  });
  return r;
}
