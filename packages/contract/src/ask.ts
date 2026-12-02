import { z } from "zod";
import { TapCardSchema } from "./command.js";

/** One earlier line of the talk. The client keeps the thread and sends the last few turns. */
export const AskTurnSchema = z.object({ role: z.enum(["user", "assistant"]), text: z.string().min(1).max(2000) });
export type AskTurn = z.infer<typeof AskTurnSchema>;

export const ASK_HISTORY_TURNS = 6;

export const AskRequestSchema = z.object({
  text: z.string().trim().min(1).max(1000),
  history: z.array(AskTurnSchema).max(ASK_HISTORY_TURNS).default([]),
  /** The card the orb last read back, still waiting for his yes or no. */
  pending: z.string().uuid().optional(),
});
export type AskRequest = z.infer<typeof AskRequestSchema>;

/** The spoken answer, plus the card when an act is waiting for his yes. A card runs only when a later line answers it yes. */
export const AskReplySchema = z.object({
  text: z.string(),
  card: z.object({ card: TapCardSchema, cardId: z.string() }).optional(),
});
export type AskReply = z.infer<typeof AskReplySchema>;

/**
 * What `claude -p` must return. `confirm` asks for a tier 2-3 act (merge, send, spend): the BFF turns it into a card, never runs it.
 * `background` is a task for a detached session the BFF launches with the same locked-down tools.
 * `answer` is his reply to the act waiting on him: yes runs the card the BFF holds, no drops it.
 */
export const ModelReplySchema = z.object({
  say: z.string(),
  confirm: z.object({ commandId: z.string(), args: z.record(z.unknown()).default({}), summary: z.string().default("") }).optional(),
  background: z.string().optional(),
  answer: z.enum(["yes", "no"]).optional(),
});
export type ModelReply = z.infer<typeof ModelReplySchema>;
