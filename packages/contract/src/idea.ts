import { z } from "zod";

export const IdeaInputSchema = z.object({ text: z.string().min(1) });
export type IdeaInput = z.infer<typeof IdeaInputSchema>;

export const DraftCardSchema = z.object({
  title: z.string(),
  criteria: z.array(z.string()),
});
export type DraftCard = z.infer<typeof DraftCardSchema>;

/** Preview writes nothing: it only suggests where the idea goes and what the card would say. */
export const IdeaPreviewSchema = z.object({
  projectId: z.string(),
  card: DraftCardSchema,
});
export type IdeaPreview = z.infer<typeof IdeaPreviewSchema>;

export const IdeaCreatedSchema = z.object({
  cardId: z.string(),
  projectId: z.string(),
});
export type IdeaCreated = z.infer<typeof IdeaCreatedSchema>;
