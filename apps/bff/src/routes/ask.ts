import { Hono } from "hono";
import { AskReplySchema, AskRequestSchema, CommandIdSchema, tierOf, type AskReply } from "@founderos/contract";
import { runCommand } from "../commands/registry.js";
import type { Deps } from "./deps.js";

const NO_CARD = " I couldn't set that up as a confirmation.";

/** POST /api/ask: any line of talk goes to Claude. A tier 2-3 proposal becomes a confirm card; nothing it proposes ever runs here. */
export function askRoutes(deps: Deps): Hono {
  const r = new Hono();
  r.post("/api/ask", async (c) => {
    const req = AskRequestSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!req.success) return c.json({ error: "body must be {text, history?}" }, 400);
    const out = await deps.ask(req.data);
    const reply: AskReply = { text: out.say };
    if (out.confirm) {
      const id = CommandIdSchema.safeParse(out.confirm.commandId);
      // Tier 0-1 commands run on the spot, so only tier 2-3 may pass: those only ever become a card.
      if (!id.success || tierOf(id.data) < 2) reply.text += NO_CARD;
      else {
        const user = (c.req.header("Tailscale-User-Login") ?? "").trim().toLowerCase();
        const made = await runCommand(deps, { id: id.data, args: out.confirm.args, channel: "text" }, Date.now, user);
        if (made.ok && made.result.status === "needs_tap" && made.result.cardId) reply.card = { card: made.result.card, cardId: made.result.cardId };
        else reply.text += NO_CARD;
      }
    }
    return c.json(AskReplySchema.parse(reply));
  });
  return r;
}
