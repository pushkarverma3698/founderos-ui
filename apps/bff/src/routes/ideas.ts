import { Hono } from "hono";
import { IdeaCreatedSchema, IdeaInputSchema, IdeaPreviewSchema } from "@founderos/contract";
import { NotImplementedError } from "../adapters/types.js";
import type { Deps } from "./deps.js";

export function ideaRoutes({ adapter }: Deps): Hono {
  const r = new Hono();
  r.post("/api/ideas/preview", async (c) => {
    const body = IdeaInputSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {text}" }, 400);
    try {
      return c.json(IdeaPreviewSchema.parse(await adapter.previewIdea(body.data.text)));
    } catch (err) {
      if (err instanceof NotImplementedError) return c.json({ error: err.message }, 501);
      throw err;
    }
  });
  r.post("/api/ideas", async (c) => {
    const body = IdeaInputSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {text}" }, 400);
    try {
      return c.json(IdeaCreatedSchema.parse(await adapter.createIdea(body.data.text)), 201);
    } catch (err) {
      if (err instanceof NotImplementedError) return c.json({ error: err.message }, 501);
      throw err;
    }
  });
  return r;
}
