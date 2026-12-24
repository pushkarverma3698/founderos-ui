import { z } from "zod";

export const DecisionReasonSchema = z.enum(["money", "secret", "send", "personal", "data", "access", "other"]);
export type DecisionReason = z.infer<typeof DecisionReasonSchema>;

export const DecisionStatusSchema = z.enum(["waiting", "pending", "done", "snoozed"]);
export type DecisionStatus = z.infer<typeof DecisionStatusSchema>;

/** Where a decision comes from: a tracker row, a PR pr-automerge keeps refusing, a login about to expire, a to-do only he can do (steps, a link, no input), or the one item naming tracker rows that carry no real question. */
export const DecisionKindSchema = z.enum(["tracker", "stuck-pr", "login", "fix-questions", "todo"]);
export type DecisionKind = z.infer<typeof DecisionKindSchema>;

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
  /** Absent means a tracker row. */
  kind: DecisionKindSchema.optional(),
  /** Where to look: the PR for a stuck-PR item. */
  url: z.string().url().optional(),
  /** A to-do: what to do, in order (at most 5). Never carries a secret. */
  steps: z.array(z.string()).max(5).optional(),
  /** A to-do: the path or command where something goes, named so a key is never typed into the app. */
  where: z.string().optional(),
});
export type Decision = z.infer<typeof DecisionSchema>;

export const DecisionListSchema = z.object({ decisions: z.array(DecisionSchema) });
export type DecisionList = z.infer<typeof DecisionListSchema>;

export const AnswerBodySchema = z.object({ text: z.string().min(1) });
export type AnswerBody = z.infer<typeof AnswerBodySchema>;

/** What the BFF does with a decision action. `held` = queued for the 10 s undo window; nothing written yet. */
export const DecisionActionKindSchema = z.enum(["default", "answer", "later", "done", "cant"]);
export type DecisionActionKind = z.infer<typeof DecisionActionKindSchema>;

export const DecisionActionResultSchema = z.object({
  id: z.string(),
  action: z.enum(["default", "answer", "later", "done", "cant", "undo"]),
  state: z.enum(["held", "cancelled"]),
  /** ISO time the held action is handed to the adapter. */
  commitAt: z.string().datetime().optional(),
});
export type DecisionActionResult = z.infer<typeof DecisionActionResultSchema>;

/** "Can't" on a to-do may carry a short reason. */
export const CantBodySchema = z.object({ text: z.string().max(500).optional() });
export type CantBody = z.infer<typeof CantBodySchema>;
