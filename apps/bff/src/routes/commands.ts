import { Hono } from "hono";
import { listCommands, TAP_HEADER } from "@founderos/contract";
import { confirmCard } from "../commands/confirm.js";
import { runCommand } from "../commands/registry.js";
import type { Deps } from "./deps.js";

/** The founder as Tailscale Serve names him. Empty when the BFF runs open (dev, mock, e2e). */
const userOf = (login: string | undefined): string => (login ?? "").trim().toLowerCase();

/** One POST for every surface: voice, text, buttons, the palette, Siri Shortcuts, Telegram, the car. */
export function commandRoutes(deps: Deps): Hono {
  const r = new Hono();
  r.get("/api/commands", (c) => c.json(listCommands()));
  r.post("/api/commands", async (c) => {
    const out = await runCommand(deps, await c.req.json().catch(() => undefined), Date.now, userOf(c.req.header("Tailscale-User-Login")));
    return out.ok ? c.json(out.result, out.status) : c.json({ error: out.error }, out.status);
  });
  r.post("/api/commands/confirm", async (c) => {
    // Not auth: any client can send this header. It only stops a call that never came from the web app's tap button.
    if (c.req.header(TAP_HEADER) !== "1") return c.json({ error: "confirm is a tap on a card, not an API call" }, 403);
    const out = await confirmCard(deps, await c.req.json().catch(() => undefined), userOf(c.req.header("Tailscale-User-Login")));
    return out.ok ? c.json(out.result) : c.json({ error: out.error }, out.status);
  });
  return r;
}
