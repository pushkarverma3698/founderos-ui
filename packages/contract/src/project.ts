import { z } from "zod";
import { ReleaseSchema } from "./release.js";

export const CiStateSchema = z.enum(["green", "red", "none"]);
export type CiState = z.infer<typeof CiStateSchema>;

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  repo: z.string(),
  decisionsWaiting: z.number().int().nonnegative(),
  lastRunAt: z.string().datetime().optional(),
  ciState: CiStateSchema,
  release: ReleaseSchema.optional(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const ProjectListSchema = z.object({ projects: z.array(ProjectSchema) });
export type ProjectList = z.infer<typeof ProjectListSchema>;
