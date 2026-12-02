import { z } from "zod";
import { CiStateSchema } from "./project.js";
import { ProofSchema } from "./proof.js";

export const RunStateSchema = z.enum(["running", "ok", "failed", "skipped"]);
export type RunState = z.infer<typeof RunStateSchema>;

export const PrRefSchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  url: z.string(),
  /** What the PR body says about how it was verified; set by the live adapter from the body it already fetched. */
  proof: ProofSchema.optional(),
});
export type PrRef = z.infer<typeof PrRefSchema>;

export const RunSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  routine: z.string(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().optional(),
  state: RunStateSchema,
  /** Merged PRs this run produced. */
  prs: z.array(PrRefSchema),
  ci: CiStateSchema,
});
export type Run = z.infer<typeof RunSchema>;

export const RunListSchema = z.object({ runs: z.array(RunSchema) });
export type RunList = z.infer<typeof RunListSchema>;
