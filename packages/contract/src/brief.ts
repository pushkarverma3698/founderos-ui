import { z } from "zod";
import { DriveSummarySchema } from "./journal.js";
import { CiStateSchema } from "./project.js";
import { ProofSchema } from "./proof.js";

export const BriefLineSchema = z.object({
  kind: z.enum(["merged", "ci-red", "run", "decision"]),
  text: z.string(),
  at: z.string().datetime(),
  /** Where the line links to: a PR url, or `/decide` for a decision. */
  href: z.string().optional(),
  /** Merged lines only: the PR's verified / not-verified sections. */
  proof: ProofSchema.optional(),
});
export type BriefLine = z.infer<typeof BriefLineSchema>;

export const BriefProjectSchema = z.object({
  projectId: z.string(),
  name: z.string(),
  ciState: CiStateSchema,
  lines: z.array(BriefLineSchema),
  /** Built by the BFF from titles and counts (no model): one line to read first. */
  headline: z.string().optional(),
  /** The titles behind the headline, one line. */
  detail: z.string().optional(),
  /** The release line (beta vs main vs prod), when the project has a beta branch. */
  release: z.string().optional(),
});
export type BriefProject = z.infer<typeof BriefProjectSchema>;

export const BriefSchema = z.object({
  since: z.string().datetime(),
  generatedAt: z.string().datetime(),
  projects: z.array(BriefProjectSchema),
  /** What was decided on the last finished drive, one sentence. */
  drive: DriveSummarySchema.optional(),
});
export type Brief = z.infer<typeof BriefSchema>;

/** POST /api/brief/seen: `at` is the brief's generatedAt, so what arrived after he looked stays unseen. */
export const MarkSeenBodySchema = z.object({ at: z.string().datetime().optional() });
export type MarkSeenBody = z.infer<typeof MarkSeenBodySchema>;

export const SeenSchema = z.object({ since: z.string().datetime() });
export type Seen = z.infer<typeof SeenSchema>;
