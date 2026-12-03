import { Hono } from "hono";
import { AskReplySchema, AskRequestSchema, CommandIdSchema, tierOf, type AskReply } from "@founderos/contract";
import { confirmCard } from "../commands/confirm.js";
import { runCommand } from "../commands/registry.js";
import { limitLine, limitNote } from "../ask/limit.js";
import type { Deps } from "./deps.js";

const NO_CARD = " I couldn't set that up as a confirmation.";

/**
 * POST /api/ask: any line of talk goes to Claude. A tier 2-3 proposal becomes a card that is read back to him.
 * His next line answers it: Claude's `answer: "yes"` runs the card through the same checks as a tap (single use, his own card,
 * pinned PR head, expiry), "no" drops it. Claude never runs it; it only says what he said.
 */
export function askRoutes(deps: Deps): Hono {
  const r = new Hono();
  r.post("/api/ask", async (c) => {
    const req = AskRequestSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!req.success) return c.json({ error: "body must be {text, history?, pending?}" }, 400);
    const user = (c.req.header("Tailscale-User-Login") ?? "").trim().toLowerCase();
    const held = req.data.pending ? deps.cards.peek(req.data.pending) : undefined;
    const waiting = held && held.user === user && Date.parse(held.card.pins.expiresAt) > Date.now() ? held : undefined;
    // allow-failopen: the limit check is a hint for the answer; without it the answer goes out as before
    const limit = await (deps.adapter.githubLimit?.() ?? Promise.resolve(null)).catch(() => null);
    const out = await deps.ask({ text: req.data.text, history: req.data.history, waitingOn: waiting?.card.summary, ...(limit ? { githubNote: limitNote(limit, Date.now()) } : {}) });

    if (waiting && out.answer === "yes") {
      const done = await confirmCard(deps, { cardId: waiting.id, channel: waiting.channel }, user);
      return c.json(AskReplySchema.parse({ text: done.ok ? done.result.message : `That didn't go through: ${done.error}.` }));
    }
    if (waiting && out.answer === "no") deps.cards.take(waiting.id);

    const reply: AskReply = { text: out.say };
    if (out.confirm) {
      const id = CommandIdSchema.safeParse(out.confirm.commandId);
      // Tier 0-1 commands run on the spot, so only tier 2-3 may pass: those only ever become a card.
      if (!id.success || tierOf(id.data) < 2) reply.text += NO_CARD;
      else {
        const made = await runCommand(deps, { id: id.data, args: out.confirm.args, channel: "text" }, Date.now, user);
        if (made.ok && made.result.status === "needs_tap" && made.result.cardId) reply.card = { card: made.result.card, cardId: made.result.cardId };
        else {
          // His "Yes?" would run nothing, so the read-back goes and the real reason is spoken instead.
          const why = made.ok ? `no card for ${id.data}` : made.error;
          console.error(`ask: no card for ${id.data} ${JSON.stringify(out.confirm.args)}: ${why}`);
          reply.text = `I couldn't set that up as a confirmation: ${why}. Nothing will run on a yes.`;
        }
      }
    } else if (waiting && !out.answer) reply.card = { card: waiting.card, cardId: waiting.id }; // still waiting: keep it on screen and in play
    if (limit) reply.text = `${limitLine(limit, Date.now())} ${reply.text}`; // never a partial answer with no reason
    return c.json(AskReplySchema.parse(reply));
  });
  return r;
}
