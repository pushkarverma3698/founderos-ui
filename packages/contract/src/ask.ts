import { z } from "zod";
import { TapCardSchema } from "./command.js";

/** One earlier line of the talk. The client keeps the thread and sends the last few turns. */
export const AskTurnSchema = z.object({ role: z.enum(["user", "assistant"]), text: z.string().min(1).max(2000) });
export type AskTurn = z.infer<typeof AskTurnSchema>;

export const ASK_HISTORY_TURNS = 6;

export const AskRequestSchema = z.object({
  text: z.string().trim().min(1).max(1000),
  history: z.array(AskTurnSchema).max(ASK_HISTORY_TURNS).default([]),
});
export type AskRequest = z.infer<typeof AskRequestSchema>;

/** The spoken answer, plus a confirm card when the answer proposes an act. The card is never run by /api/ask. */
export const AskReplySchema = z.object({
  text: z.string(),
  card: z.object({ card: TapCardSchema, cardId: z.string() }).optional(),
});
export type AskReply = z.infer<typeof AskReplySchema>;

/**
 * What `claude -p` must return. `confirm` asks for a tier 2-3 act (merge, send, spend): the BFF turns it into a card, never runs it.
 * `background` is a task for a detached session the BFF launches with the same locked-down tools.
 */
export const ModelReplySchema = z.object({
  say: z.string(),
  confirm: z.object({ commandId: z.string(), args: z.record(z.unknown()).default({}), summary: z.string().default("") }).optional(),
  background: z.string().optional(),
});
export type ModelReply = z.infer<typeof ModelReplySchema>;
