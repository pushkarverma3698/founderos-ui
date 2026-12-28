import { z } from "zod";

export const HealthSchema = z.object({ ok: z.literal(true), push: z.enum(["on", "off"]).optional() });
export type Health = z.infer<typeof HealthSchema>;

export * from "./proof.js";
export * from "./brief.js";
export * from "./decision.js";
export * from "./event.js";
export * from "./idea.js";
export * from "./project.js";
export * from "./release.js";
export * from "./run.js";
export * from "./metrics.js";
export * from "./intents.js";
export * from "./command.js";
export * from "./command-text.js";
export * from "./ask.js";
export * from "./push.js";
export * from "./trip.js";
export * from "./needs.js";
export * from "./journal.js";
export * from "./speech.js";
export * from "./startups.js";
export * from "./approvals.js";
