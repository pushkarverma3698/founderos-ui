import { channelAllowed, checkCard, ConfirmRequestSchema, type ConfirmResult, type TapCard } from "@founderos/contract";
import { InvalidInputError, NotImplementedError } from "../adapters/types.js";
import { record } from "../journal.js";
import type { Deps } from "../routes/deps.js";
import { refuse, type Fail } from "./types.js";

/** v1 links the existing FounderOS approval Mini App; answering HITL rows inside this app is a later card. */
export const HITL_LINK = "/apply";
const REASON: Record<string, string> = {
  expired: "that card expired; ask again",
  "head-moved": "the PR head moved since you saw the card; ask again",
  "amount-over-cap": "the amount is over the card's cap",
};

export type ConfirmOut = { ok: true; result: ConfirmResult } | Fail;

/**
 * Runs a tier 2-3 card the BFF issued. Rule 4: nothing here sends as the founder or moves real money.
 * Order matters: every refusal that is not about the card itself happens before the card is spent, and the spend
 * (`take`) is synchronous, so two taps at once cannot both run it.
 */
export async function confirmCard(deps: Deps, body: unknown, user: string, now: () => number = Date.now): Promise<ConfirmOut> {
  const req = ConfirmRequestSchema.safeParse(body);
  if (!req.success) return refuse(400, req.error.issues[0]?.message ?? "bad request");
  const held = deps.cards.peek(req.data.cardId);
  if (!held) return refuse(404, "no such card (used, expired or never issued)");
  if (held.user !== user) return refuse(403, "that card belongs to someone else");
  const { commandId: id, args, pins } = held.card;
  if (!channelAllowed(id, req.data.channel) || !channelAllowed(id, held.channel)) return refuse(403, `${id}: buttons only, not ${req.data.channel}`);
  if (!deps.cards.take(held.id)) return refuse(404, "no such card (used, expired or never issued)");

  const amount = id === "spend" ? Number(args.amount) : undefined;
  const early = checkCard(held.card, { at: new Date(now()), headSha: pins.headSha, amount });
  if (!early.valid) return refuse(early.reason === "expired" ? 410 : 409, REASON[early.reason] ?? early.reason);
  try {
    if (id === "merge-pr") {
      const merged = await mergePr(deps, held.card, now);
      if (merged.ok) record(deps.journal, user, id, req.data.channel, args, now());
      return merged;
    }
    if (id === "spend") {
      const a = args as { what: string; amount: number };
      if (!deps.adapter.recordSpend) return handoff(id, "Approve it in FounderOS: this app never moves money.", HITL_LINK);
      await deps.adapter.recordSpend(a.what, a.amount);
      return { ok: true, result: { status: "done", id, message: `Recorded a spend of ${a.amount} on ${a.what} (mock; no money moved).` } };
    }
    return handoff(id, "Nothing was sent. Approve the send in FounderOS.", HITL_LINK);
  } catch (err) {
    if (err instanceof InvalidInputError) return refuse(400, err.message);
    if (err instanceof NotImplementedError) return refuse(501, err.message);
    throw err;
  }
}

const handoff = (id: ConfirmResult["id"], message: string, link: string): ConfirmOut => ({ ok: true, result: { status: "handoff", id, message, link } });

async function mergePr(deps: Deps, card: TapCard, now: () => number): Promise<ConfirmOut> {
  const { projectId, pr } = card.args as { projectId: string; pr: number };
  const { adapter } = deps;
  if (!adapter.mergePr || !adapter.prHead) return refuse(501, "merging is not available on this adapter");
  const pinned = card.pins.headSha as string;
  const fresh = checkCard(card, { at: new Date(now()), headSha: await adapter.prHead(projectId, pr) });
  if (!fresh.valid) return refuse(fresh.reason === "expired" ? 410 : 409, REASON[fresh.reason] ?? fresh.reason);
  const done = await adapter.mergePr(projectId, pr, pinned);
  return { ok: true, result: { status: "done", id: "merge-pr", message: `Merged PR ${pr} on ${projectId} at ${done.sha.slice(0, 8)}.` } };
}
