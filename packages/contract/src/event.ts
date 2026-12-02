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
    /** Set when the red is one branch run (beta or main) rather than a PR; the push router dedupes on it. */
    runId: z.number().int().positive().optional(),
    pr: z.object({ number: z.number().int().positive(), title: z.string(), url: z.string() }),
  }),
  z.object({ type: z.literal("decision.new"), at: z.string().datetime(), decision: DecisionSchema }),
]);
export type Event = z.infer<typeof EventSchema>;
