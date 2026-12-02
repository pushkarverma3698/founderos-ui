import { Hono } from "hono";
import { IdeaDraftSchema, IdeaInputSchema, IdeaPreviewSchema } from "@founderos/contract";
import { buildNow, fileDraft } from "../commands/work.js";
import { InvalidInputError, NotImplementedError } from "../adapters/types.js";
import type { Deps } from "./deps.js";

/** The founder's own mistakes (unknown project, bad name) are 400s; a missing feature is 501. */
function fail(c: { json: (body: { error: string }, status: 400 | 501) => Response }, err: unknown): Response {
  if (err instanceof InvalidInputError) return c.json({ error: err.message }, 400);
  if (err instanceof NotImplementedError) return c.json({ error: err.message }, 501);
  throw err;
}

export function ideaRoutes(deps: Deps): Hono {
  const { adapter } = deps;
  const r = new Hono();
  r.post("/api/ideas/preview", async (c) => {
    const body = IdeaInputSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {text}" }, 400);
    try {
      return c.json(IdeaPreviewSchema.parse(await adapter.previewIdea(body.data.text)));
    } catch (err) {
      return fail(c, err);
    }
  });
  r.post("/api/ideas", async (c) => {
    const body = IdeaDraftSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {projectId, type, card: {title, why, doneWhen}}" }, 400);
    const out = await fileDraft(deps, body.data);
    return out.ok ? c.json(out.data, 201) : c.json({ error: out.error }, out.status as 400 | 501);
  });
  r.post("/api/routines/:project/start", async (c) => {
    const out = await buildNow(deps, { projectId: c.req.param("project") });
    return out.ok ? c.json(out.data) : c.json({ error: out.error }, out.status as 400 | 501);
  });
  return r;
}
