import { Hono } from "hono";
import { runCommand } from "../commands/registry.js";
import type { Deps } from "./deps.js";

/** One POST for every surface: voice, text, buttons, the palette, Siri Shortcuts, Telegram, the car. */
export function commandRoutes(deps: Deps): Hono {
  const r = new Hono();
  r.post("/api/commands", async (c) => {
    const out = await runCommand(deps, await c.req.json().catch(() => undefined));
    return out.ok ? c.json(out.result, out.status) : c.json({ error: out.error }, out.status);
  });
  return r;
}
