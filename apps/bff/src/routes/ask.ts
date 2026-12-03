import { Hono } from "hono";
import { AskReplySchema, AskRequestSchema, type AskReply } from "@founderos/contract";
import { actOrAsk } from "../commands/act.js";
import { confirmCard } from "../commands/confirm.js";
import { limitLine, limitNote } from "../ask/limit.js";
import type { Deps } from "./deps.js";

/**
 * POST /api/ask: any line of talk goes to Claude. Its proposal goes through `actOrAsk`: reversible work runs at once and is
 * reported in one line; money, sends, main and the rest of the founder's list become a card read back to him.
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

    let reply: AskReply = { text: out.say };
    const acted = out.confirm ? await actOrAsk(deps, out.confirm, user) : undefined;
    if (acted) reply = acted;
    else if (waiting && !out.answer) reply.card = { card: waiting.card, cardId: waiting.id }; // still waiting: keep it on screen and in play
    if (limit) reply.text = `${limitLine(limit, Date.now())} ${reply.text}`; // never a partial answer with no reason
    return c.json(AskReplySchema.parse(reply));
  });
  return r;
}
