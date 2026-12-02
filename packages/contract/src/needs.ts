import { z } from "zod";

/** Where a need comes from. A PR pr-automerge keeps refusing and one just waiting for review are both "pr". */
export const NeedSourceSchema = z.enum(["tracker", "pr", "login", "approvals"]);
export type NeedSource = z.infer<typeof NeedSourceSchema>;

/** The one thing he can do about it: a link to open, or a decision to answer in Decide. */
export const NeedActionSchema = z.object({
  label: z.string(),
  url: z.string().url().optional(),
  decisionId: z.string().optional(),
});

/** One row of "Needs you": what, why it needs him, what happens if he does nothing, and one action. */
export const NeedSchema = z.object({
  id: z.string(),
  source: NeedSourceSchema,
  project: z.string(),
  what: z.string(),
  why: z.string(),
  /** What happens if he does nothing. */
  default: z.string(),
  action: NeedActionSchema,
  askedAt: z.string().datetime(),
  /** A row that says a source is not connected yet. It is shown, never counted. */
  placeholder: z.boolean().optional(),
});
export type Need = z.infer<typeof NeedSchema>;

export const NeedListSchema = z.object({ needs: z.array(NeedSchema), count: z.number().int().nonnegative() });
export type NeedList = z.infer<typeof NeedListSchema>;

/** Placeholders are rows, not work: the chip and the spoken answer count only real needs. */
export const realNeeds = (needs: readonly Need[]): Need[] => needs.filter((n) => !n.placeholder);

/** "3 waiting for you. Top 3: a; b; c." The spoken form of the list. */
export function spokenNeeds(needs: readonly Need[]): string {
  const real = realNeeds(needs);
  if (real.length === 0) return "Nothing is waiting.";
  const top = real.slice(0, 3).map((n) => n.what.replace(/[.!?]+$/, ""));
  return `${real.length} waiting for you. ${real.length > 3 ? "Top 3" : "They are"}: ${top.join("; ")}.`;
}
