import { z } from "zod";
import { DecisionSchema } from "./decision.js";
import { RunSchema } from "./run.js";

export const EventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("run.started"), at: z.string().datetime(), run: RunSchema }),
  z.object({
    type: z.literal("merge"),
    at: z.string().datetime(),
    projectId: z.string(),
    pr: z.object({ number: z.number().int().positive(), title: z.string(), url: z.string() }),
  }),
  z.object({
    type: z.literal("ci.red"),
    at: z.string().datetime(),
    projectId: z.string(),
    /** Set when the red is one branch run (beta or main); the push router dedupes on it. Such an event has no `pr`. */
    runId: z.number().int().positive().optional(),
    /** Workflow name and head branch of the red run; with the project they are the dedupe key. */
    workflow: z.string().optional(),
    branch: z.string().optional(),
    /** Title and link of the red run, carried with runId. */
    run: z.object({ title: z.string(), url: z.string() }).optional(),
    /** Set when the red is a PR's CI. Absent for a branch run. */
    pr: z.object({ number: z.number().int().positive(), title: z.string(), url: z.string() }).optional(),
  }),
  /** The newest run of a workflow on a branch is green: its red alert is cleared. */
  z.object({ type: z.literal("ci.green"), at: z.string().datetime(), projectId: z.string(), workflow: z.string(), branch: z.string() }),
  z.object({ type: z.literal("decision.new"), at: z.string().datetime(), decision: DecisionSchema }),
]);
export type Event = z.infer<typeof EventSchema>;
