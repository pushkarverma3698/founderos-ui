import { Hono } from "hono";
import { IdeaCreatedSchema, IdeaInputSchema, IdeaPreviewSchema } from "@founderos/contract";
import type { Deps } from "./deps.js";

export function ideaRoutes({ adapter }: Deps): Hono {
  const r = new Hono();
  r.post("/api/ideas/preview", async (c) => {
    const body = IdeaInputSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {text}" }, 400);
    return c.json(IdeaPreviewSchema.parse(await adapter.previewIdea(body.data.text)));
  });
  r.post("/api/ideas", async (c) => {
    const body = IdeaInputSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "body must be {text}" }, 400);
    return c.json(IdeaCreatedSchema.parse(await adapter.createIdea(body.data.text)), 201);
  });
  return r;
}
