import { z } from "zod";

export const DecisionReasonSchema = z.enum(["money", "secret", "send", "personal", "data", "access", "other"]);
export type DecisionReason = z.infer<typeof DecisionReasonSchema>;

export const DecisionStatusSchema = z.enum(["waiting", "pending", "done", "snoozed"]);
export type DecisionStatus = z.infer<typeof DecisionStatusSchema>;

export const DecisionSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  taskId: z.string(),
  title: z.string(),
  question: z.string(),
  default: z.string(),
  reason: DecisionReasonSchema,
  reversible: z.boolean(),
  askedAt: z.string().datetime(),
  status: DecisionStatusSchema,
  snoozedUntil: z.string().datetime().optional(),
});
export type Decision = z.infer<typeof DecisionSchema>;

export const DecisionListSchema = z.object({ decisions: z.array(DecisionSchema) });
export type DecisionList = z.infer<typeof DecisionListSchema>;

export const AnswerBodySchema = z.object({ text: z.string().min(1) });
export type AnswerBody = z.infer<typeof AnswerBodySchema>;

/** What the BFF does with a decision action. `held` = queued for the 10 s undo window; nothing written yet. */
export const DecisionActionKindSchema = z.enum(["default", "answer", "later"]);
export type DecisionActionKind = z.infer<typeof DecisionActionKindSchema>;

export const DecisionActionResultSchema = z.object({
  id: z.string(),
  action: z.enum(["default", "answer", "later", "undo"]),
  state: z.enum(["held", "cancelled"]),
  /** ISO time the held action is handed to the adapter. */
  commitAt: z.string().datetime().optional(),
});
export type DecisionActionResult = z.infer<typeof DecisionActionResultSchema>;
