import {
  channelAllowed,
  CommandRequestSchema,
  COMMANDS,
  parseCommandText,
  type Channel,
  type CommandId,
  type CommandResult,
} from "@founderos/contract";
import { record } from "../journal.js";
import type { Deps } from "../routes/deps.js";
import { answer, cant, done, later, takeDefault } from "./decisions.js";
import { brief, release, status, waiting } from "./reads.js";
import { makeCard } from "./tap.js";
import { refuse, type Fail, type Handler, type Out } from "./types.js";
import { buildNow, fileIdea, park, rerunCi } from "./work.js";

type Raw = (deps: Deps, args: Record<string, unknown>) => Promise<Out>;
/** Args are already parsed against the command's zod schema, so the cast only restores the type. */
const raw = <A>(h: Handler<A>): Raw => (d, a) => h(d, a as A);

/** One handler per tier 0-1 command. Tier 2-3 have none: they only ever become a card. */
export const HANDLERS: Record<Exclude<CommandId, "approve-send" | "merge-pr" | "spend">, Raw> = {
  brief: raw(async (d, a: { since?: string }) => brief(d, { since: a.since ? new Date(a.since) : undefined })),
  status: raw(status),
  waiting: raw(waiting),
  release: raw(release),
  "take-default": raw(takeDefault),
  later: raw(later),
  done: raw(done),
  cant: raw(cant),
  park: raw(park),
  answer: raw(answer),
  "file-idea": raw(fileIdea),
  "build-now": raw(buildNow),
  "rerun-ci": raw(rerunCi),
};

const DECISION_COMMANDS: ReadonlySet<CommandId> = new Set(["take-default", "later", "answer", "done", "cant"]);
const NO_TAP: ReadonlySet<Channel> = new Set(["voice", "car"]);

/** A decision whose reason is not "other" (money, send, secret, ...) is a tier-2+ act: voice and car never touch it, as in Decide. */
async function gatedForChannel(deps: Deps, id: CommandId, args: Record<string, unknown>, channel: Channel): Promise<boolean> {
  if (!DECISION_COMMANDS.has(id) || !NO_TAP.has(channel)) return false;
  const row = (await deps.decisions.list()).find((d) => d.id === args.decisionId);
  return row !== undefined && row.reason !== "other";
}

export type RunOut ={ ok: true; result: CommandResult; status: 200 | 201 } | Fail;

/** The one door. Parses the request, checks the channel, then runs the handler or builds a card. */
export async function runCommand(deps: Deps, body: unknown, now: () => number = Date.now, user = ""): Promise<RunOut> {
  const req = CommandRequestSchema.safeParse(body);
  if (!req.success) return refuse(400, req.error.issues[0]?.message ?? "bad request");
  let id = req.data.id;
  let args = req.data.args;
  if (req.data.text !== undefined) {
    const parsed = parseCommandText(req.data.text);
    if (!parsed.id) return { ok: true, status: 200, result: { status: "none", message: "I did not catch a command" } };
    id = parsed.id;
    args = { ...args, ...parsed.args };
  }
  if (!id) return refuse(400, "no command");
  const def = COMMANDS[id];
  if (!channelAllowed(id, req.data.channel)) return refuse(403, `${id} is tier ${def.tier}: buttons only, not ${req.data.channel}`);
  const parsedArgs = def.args.safeParse(args);
  if (!parsedArgs.success) return refuse(400, `${id}: ${parsedArgs.error.issues.map((i) => `${i.path.join(".") || "args"} ${i.message}`).join("; ")}`);
  if (await gatedForChannel(deps, id, parsedArgs.data as Record<string, unknown>, req.data.channel))
    return refuse(403, `${id} on a money, send or secret decision: buttons only, not ${req.data.channel}`);
  if (def.tier >= 2) {
    const card = await makeCard(deps, id, parsedArgs.data as Record<string, unknown>, now());
    if (!("card" in card)) return card;
    const cardId = deps.cards.issue(card.card, user, req.data.channel, now());
    return { ok: true, status: 200, result: { status: "needs_tap", id, tier: def.tier, card: card.card, cardId } };
  }
  const out = await HANDLERS[id as keyof typeof HANDLERS](deps, parsedArgs.data as Record<string, unknown>);
  if (!out.ok) return out;
  if (!out.replay) record(deps.journal, user, id, req.data.channel, parsedArgs.data as Record<string, unknown>, now());
  return { ok: true, status: out.status ?? 200, result: { status: "ok", id, tier: def.tier, data: out.data } };
}
