import { COMMANDS, type CommandId, type TapCard } from "@founderos/contract";
import { InvalidInputError, NotImplementedError } from "../adapters/types.js";
import type { Deps } from "../routes/deps.js";
import { refuse } from "./types.js";

export const CARD_TTL_MS = 5 * 60_000;
export type CardOut = { card: TapCard } | ReturnType<typeof refuse>;

/** Tier 2-3 never run here. They become a card to tap; a tier-3 card pins what the founder saw. */
export async function makeCard(deps: Deps, id: CommandId, args: Record<string, unknown>, now: number): Promise<CardOut> {
  const tier = COMMANDS[id].tier;
  if (tier !== 2 && tier !== 3) throw new Error(`${id} is tier ${tier}`);
  const pins: TapCard["pins"] = { expiresAt: new Date(now + CARD_TTL_MS).toISOString() };
  try {
    let summary: string;
    if (id === "merge-pr") {
      const a = args as { projectId: string; pr: number };
      if (!deps.adapter.prHead) throw new NotImplementedError("this adapter cannot read a PR head");
      pins.headSha = await deps.adapter.prHead(a.projectId, a.pr);
      summary = `Merge PR ${a.pr} on ${a.projectId} at ${pins.headSha.slice(0, 8)}`;
    } else if (id === "spend") {
      const a = args as { what: string; amount: number };
      pins.amountCap = a.amount;
      summary = `Spend up to ${a.amount} on ${a.what}`;
    } else {
      summary = `Send what decision ${String(args.decisionId)} approved`;
    }
    return { card: { commandId: id, tier, summary, args, pins } };
  } catch (err) {
    if (err instanceof InvalidInputError) return refuse(400, err.message);
    if (err instanceof NotImplementedError) return refuse(501, err.message);
    throw err;
  }
}
