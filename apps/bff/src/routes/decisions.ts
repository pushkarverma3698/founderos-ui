import { Hono } from "hono";
import { AnswerBodySchema, DecisionActionResultSchema, DecisionListSchema } from "@founderos/contract";
import type { ActionOutcome } from "../decisions.js";
import type { Deps } from "./deps.js";

export function decisionRoutes({ decisions }: Deps): Hono {
  const r = new Hono();
  const reply = (c: { json: (b: unknown, s?: 200 | 404 | 409) => Response }, o: ActionOutcome): Response =>
    o.ok ? c.json(DecisionActionResultSchema.parse(o.result)) : c.json({ error: o.error }, o.status);

  const keyOf = (c: { req: { header: (n: string) => string | undefined } }) => c.req.header("idempotency-key")?.slice(0, 128) || undefined;

  r.get("/api/decisions", async (c) => c.json(DecisionListSchema.parse({ decisions: await decisions.list() })));
  r.post("/api/decisions/:id/default", async (c) => reply(c, await decisions.act(c.req.param("id"), { kind: "default" }, keyOf(c))));
  r.post("/api/decisions/:id/later", async (c) => reply(c, await decisions.act(c.req.param("id"), { kind: "later" }, keyOf(c))));
  r.post("/api/decisions/:id/undo", (c) => reply(c, decisions.undo(c.req.param("id"))));
  r.post("/api/decisions/:id/answer", async (c) => {
    const body = AnswerBodySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {text}" }, 400);
    return reply(c, await decisions.act(c.req.param("id"), { kind: "answer", text: body.data.text }, keyOf(c)));
  });
  return r;
}
