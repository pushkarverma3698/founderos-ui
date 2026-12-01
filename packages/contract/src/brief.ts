import { z } from "zod";
import { CiStateSchema } from "./project.js";

export const BriefLineSchema = z.object({
  kind: z.enum(["merged", "ci-red", "run", "decision"]),
  text: z.string(),
  at: z.string().datetime(),
});
export type BriefLine = z.infer<typeof BriefLineSchema>;

export const BriefProjectSchema = z.object({
  projectId: z.string(),
  name: z.string(),
  ciState: CiStateSchema,
  lines: z.array(BriefLineSchema),
});
export type BriefProject = z.infer<typeof BriefProjectSchema>;

export const BriefSchema = z.object({
  since: z.string().datetime(),
  generatedAt: z.string().datetime(),
  projects: z.array(BriefProjectSchema),
});
export type Brief = z.infer<typeof BriefSchema>;
