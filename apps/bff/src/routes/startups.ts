import { Hono } from "hono";
import { StartupListSchema } from "@founderos/contract";
import type { Deps } from "./deps.js";

/** Read only: what he does with a startup is still recorded in Telegram. */
export function startupRoutes({ adapter }: Deps): Hono {
  const r = new Hono();
  r.get("/api/startups", async (c) => {
    if (!adapter.listStartups) return c.json({ error: "this adapter has no startups" }, 501);
    return c.json(StartupListSchema.parse(await adapter.listStartups()));
  });
  return r;
}
