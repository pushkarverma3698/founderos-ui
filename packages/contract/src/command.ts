import { z } from "zod";

/** Every surface that can send a command. */
export const ChannelSchema = z.enum(["button", "palette", "text", "shortcut", "telegram", "voice", "car"]);
export type Channel = z.infer<typeof ChannelSchema>;

/** 0 read, 1 reversible, 2 sent as him, 3 money / delete / release / secret / access. */
export const TierSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
export type Tier = z.infer<typeof TierSchema>;

const decisionId = z.object({ decisionId: z.string().min(1) });
const project = z.object({ projectId: z.string().min(1) });

const ALL: Channel[] = ["button", "palette", "text", "shortcut", "telegram", "voice", "car"];
/** Surfaces that can show a card and take a tap. Voice and car never can, so they never run tier 2-3. */
const CAN_TAP: Channel[] = ["button", "palette", "text", "shortcut", "telegram"];

export const COMMANDS = {
  brief: { tier: 0, channels: ALL, args: z.object({ since: z.string().datetime().optional() }) },
  status: { tier: 0, channels: ALL, args: z.object({}) },
  waiting: { tier: 0, channels: ALL, args: z.object({}) },
  release: { tier: 0, channels: ALL, args: z.object({}) },
  "take-default": { tier: 1, channels: ALL, args: decisionId },
  later: { tier: 1, channels: ALL, args: decisionId },
  done: { tier: 1, channels: ALL, args: decisionId },
  cant: { tier: 1, channels: ALL, args: decisionId.extend({ text: z.string().min(1).optional() }) },
  park: { tier: 1, channels: ALL, args: project.extend({ taskId: z.string().regex(/^T-\d+$/) }) },
  answer: { tier: 1, channels: ALL, args: decisionId.extend({ text: z.string().min(1) }) },
  "file-idea": { tier: 1, channels: ALL, args: z.object({ text: z.string().min(1), projectId: z.string().min(1).optional() }) },
  "build-now": { tier: 1, channels: ALL, args: project },
  "rerun-ci": { tier: 1, channels: ALL, args: project },
  "approve-send": { tier: 2, channels: CAN_TAP, args: decisionId },
  "merge-pr": { tier: 3, channels: CAN_TAP, args: project.extend({ pr: z.number().int().positive() }) },
  spend: { tier: 3, channels: CAN_TAP, args: project.extend({ what: z.string().min(1), amount: z.number().positive() }) },
} as const satisfies Record<string, { tier: Tier; channels: Channel[]; args: z.ZodTypeAny }>;

export type CommandId = keyof typeof COMMANDS;
export const COMMAND_IDS = Object.keys(COMMANDS) as [CommandId, ...CommandId[]];
export const CommandIdSchema = z.enum(COMMAND_IDS);

export const tierOf = (id: CommandId): Tier => COMMANDS[id].tier;
export const needsTap = (id: CommandId): boolean => COMMANDS[id].tier >= 2;
export const channelAllowed = (id: CommandId, channel: Channel): boolean => (COMMANDS[id].channels as readonly Channel[]).includes(channel);

/** Either an id with args, or free text. Free text is turned into an id by a pure parser, never by a handler. */
export const CommandRequestSchema = z
  .object({
    id: CommandIdSchema.optional(),
    text: z.string().min(1).optional(),
    args: z.record(z.unknown()).default({}),
    channel: ChannelSchema.default("shortcut"),
  })
  .refine((r) => (r.id === undefined) !== (r.text === undefined), { message: "send exactly one of id or text" });
export type CommandRequest = z.infer<typeof CommandRequestSchema>;

/** What a tier 2-3 command shows instead of running. The pins void it if the world moves. */
export const TapCardSchema = z.object({
  commandId: CommandIdSchema,
  tier: z.union([z.literal(2), z.literal(3)]),
  summary: z.string(),
  args: z.record(z.unknown()),
  pins: z.object({
    expiresAt: z.string().datetime(),
    /** The PR head the founder saw. A moved head voids the card. */
    headSha: z.string().optional(),
    /** The most that may be spent. */
    amountCap: z.number().positive().optional(),
  }),
});
export type TapCard = z.infer<typeof TapCardSchema>;

export type CardCheck = { valid: true } | { valid: false; reason: "expired" | "head-moved" | "amount-over-cap" };

/** A card is good until it expires, the PR head moves, or the amount passes the cap. */
export function checkCard(card: TapCard, now: { at: Date; headSha?: string; amount?: number }): CardCheck {
  if (now.at.getTime() >= Date.parse(card.pins.expiresAt)) return { valid: false, reason: "expired" };
  if (card.pins.headSha !== undefined && now.headSha !== card.pins.headSha) return { valid: false, reason: "head-moved" };
  if (card.pins.amountCap !== undefined && (now.amount ?? 0) > card.pins.amountCap) return { valid: false, reason: "amount-over-cap" };
  return { valid: true };
}

export const CommandResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok"), id: CommandIdSchema, tier: TierSchema, data: z.unknown() }),
  /** `cardId` is what POST /api/commands/confirm takes: issued and kept by the BFF, single use. */
  z.object({ status: z.literal("needs_tap"), id: CommandIdSchema, tier: TierSchema, card: TapCardSchema, cardId: z.string().uuid().optional() }),
  /** Free text that matched no command. Nothing ran. */
  z.object({ status: z.literal("none"), message: z.string() }),
]);
export type CommandResult = z.infer<typeof CommandResultSchema>;

/** A tap on a card. Voice and car can never confirm; the BFF checks the channel again against the card's command. */
export const ConfirmRequestSchema = z.object({ cardId: z.string().min(1), channel: ChannelSchema.default("button") });
export type ConfirmRequest = z.infer<typeof ConfirmRequestSchema>;

/** "done": the BFF ran it. "handoff": the BFF did nothing; the founder finishes it in FounderOS (sends, real money). */
export const ConfirmResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("done"), id: CommandIdSchema, message: z.string() }),
  z.object({ status: z.literal("handoff"), id: CommandIdSchema, message: z.string(), link: z.string().optional() }),
]);
export type ConfirmResult = z.infer<typeof ConfirmResultSchema>;

/** The header only the web app sends on a confirm. Not auth: defence in depth behind Tailscale. */
export const TAP_HEADER = "X-FounderOS-Tap";

const LABELS: Record<CommandId, string> = {
  brief: "Brief me",
  status: "Status",
  waiting: "What is waiting",
  release: "Is it promoted",
  "take-default": "Take the default",
  later: "Later",
  done: "I did it",
  cant: "Can't do it",
  park: "Park a task",
  answer: "Answer a decision",
  "file-idea": "File an idea",
  "build-now": "Build now",
  "rerun-ci": "Re-run CI",
  "approve-send": "Approve a send",
  "merge-pr": "Merge a PR",
  spend: "Spend money",
};

/** One argument a command takes, so a palette can ask for it without knowing zod. */
export const CommandArgSchema = z.object({ name: z.string(), required: z.boolean(), kind: z.enum(["string", "number"]) });
export const CommandInfoSchema = z.object({
  id: CommandIdSchema,
  label: z.string(),
  tier: TierSchema,
  channels: z.array(ChannelSchema),
  args: z.array(CommandArgSchema),
});
export type CommandInfo = z.infer<typeof CommandInfoSchema>;
export const CommandListSchema = z.object({ commands: z.array(CommandInfoSchema) });
export type CommandList = z.infer<typeof CommandListSchema>;

/** The registry as plain data, for GET /api/commands. */
export function listCommands(): CommandList {
  return {
    commands: COMMAND_IDS.map((id) => {
      const shape = (COMMANDS[id].args as z.ZodObject<z.ZodRawShape>).shape;
      const args = Object.entries(shape).map(([name, t]) => ({
        name,
        required: !t.isOptional(),
        kind: (t instanceof z.ZodOptional ? t.unwrap() : t) instanceof z.ZodNumber ? ("number" as const) : ("string" as const),
      }));
      return { id, label: LABELS[id], tier: COMMANDS[id].tier, channels: [...COMMANDS[id].channels], args };
    }),
  };
}
