import { z } from "zod";

export const IdeaInputSchema = z.object({ text: z.string().min(1) });
export type IdeaInput = z.infer<typeof IdeaInputSchema>;

/** The tracker's own task types. */
export const IdeaTypeSchema = z.enum(["feature", "bug", "improvement", "chore"]);
export type IdeaType = z.infer<typeof IdeaTypeSchema>;

export const DraftCardSchema = z.object({
  title: z.string(),
  why: z.string(),
  doneWhen: z.string(),
});
export type DraftCard = z.infer<typeof DraftCardSchema>;

/** A card as the founder left it after editing the preview. This is what "File it" sends. */
export const IdeaDraftSchema = z.object({
  projectId: z.string().min(1),
  type: IdeaTypeSchema,
  card: DraftCardSchema,
});
export type IdeaDraft = z.infer<typeof IdeaDraftSchema>;

/** Preview writes nothing: it suggests where the idea goes and what the card would say. `matched` is false when no project name or keyword fit. */
export const IdeaPreviewSchema = IdeaDraftSchema.extend({
  matched: z.boolean(),
  projects: z.array(z.string()),
});
export type IdeaPreview = z.infer<typeof IdeaPreviewSchema>;

export const IdeaCreatedSchema = z.object({
  cardId: z.string(),
  projectId: z.string(),
  url: z.string().optional(),
});
export type IdeaCreated = z.infer<typeof IdeaCreatedSchema>;

/** "Build now": "started" ran the routine; "already-running" did nothing. */
export const RoutineStartSchema = z.object({
  projectId: z.string(),
  state: z.enum(["started", "already-running"]),
  watchUrl: z.string(),
});
export type RoutineStart = z.infer<typeof RoutineStartSchema>;
