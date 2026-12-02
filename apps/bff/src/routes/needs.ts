import { Hono } from "hono";
import { listNeeds } from "../needs.js";
import type { Deps } from "./deps.js";

export function needsRoutes(deps: Deps): Hono {
  const r = new Hono();
  r.get("/api/needs", async (c) => c.json(await listNeeds(deps)));
  return r;
}
