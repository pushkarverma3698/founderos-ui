import { z } from "zod";

/** Only web links reach an href: anything else in the feed fails the row, not the page. */
const WebUrl = z.string().url().regex(/^https?:\/\//i);

/** One claim with the page it was read on. `guessed`: the address was found by name, so he should check it. */
const ClaimSchema = z.object({ text: z.string(), source: WebUrl, guessed: z.boolean().optional() });

export const DossierSchema = z.object({
  kind: z.enum(["job", "client"]),
  website: ClaimSchema.nullable(),
  builds: ClaimSchema.nullable(),
  need: ClaimSchema.nullable(),
  contact: ClaimSchema.nullable(),
  roles: z.array(z.object({ title: z.string(), url: WebUrl, location: z.string().optional() })),
  other_roles: z.number().int().nonnegative(),
  facts: z.array(z.object({ kind: z.string(), text: z.string(), source: WebUrl })),
  people: z.array(z.object({ name: z.string(), role: z.string(), source: WebUrl, search: WebUrl })),
  news: z.array(z.object({ title: z.string(), url: WebUrl })),
  draft: z.string().nullable(),
  researched_at: z.string(),
});
export type Dossier = z.infer<typeof DossierSchema>;

/** One funding round as FounderOS writes it to startups-board.json. */
export const StartupSchema = z.object({
  id: z.string().min(1),
  company: z.string().min(1),
  round: z.string().nullable(),
  amount_millions: z.number().nullable(),
  currency: z.string().nullable(),
  country: z.string().nullable(),
  sector: z.string().nullable(),
  what_it_does: z.string().nullable(),
  verdict: z.enum(["job_target", "client_lead", "skip"]),
  reason: z.string(),
  announced_at: z.string().datetime(),
  article_url: z.string(),
  /** What he tapped in Telegram. */
  outreach: z.enum(["sent", "skipped", "replied"]).nullable(),
  dossier: DossierSchema.nullable(),
});
export type Startup = z.infer<typeof StartupSchema>;

/** The dossier as FounderOS stores it: camelCase, and briefs made before T-140 have no facts, people or news. */
const BoardDossierSchema = DossierSchema.omit({ other_roles: true, researched_at: true, facts: true, people: true, news: true }).extend({
  otherRoles: DossierSchema.shape.other_roles.default(0),
  researchedAt: z.string(),
  facts: DossierSchema.shape.facts.default([]),
  people: DossierSchema.shape.people.default([]),
  news: DossierSchema.shape.news.default([]),
}).transform(({ otherRoles, researchedAt, ...rest }): Dossier => ({ ...rest, other_roles: otherRoles, researched_at: researchedAt }));

/** One row of startups-board.json (FounderOS src/jobs/funded-board.ts), turned into the row the screen reads. */
export const StartupBoardRowSchema = StartupSchema.omit({ outreach: true, dossier: true }).extend({
  outreach_status: StartupSchema.shape.outreach,
  dossier: BoardDossierSchema.nullable(),
}).transform(({ outreach_status, ...rest }): Startup => ({ ...rest, outreach: outreach_status }));

/** GET /api/startups. `note` says why the list is empty or short, in words for him. */
export const StartupListSchema = z.object({
  generatedAt: z.string().datetime().nullable(),
  startups: z.array(StartupSchema),
  note: z.string().optional(),
});
export type StartupList = z.infer<typeof StartupListSchema>;

export const BOARD_VERSION = 1;
/** startups-board.json as FounderOS writes it. Rows are checked one by one, so one bad row costs one row. */
export const StartupBoardFileSchema = z.object({ version: z.literal(BOARD_VERSION), generated_at: z.string().datetime(), startups: z.array(z.unknown()) });
export type StartupBoardFile = z.infer<typeof StartupBoardFileSchema>;
