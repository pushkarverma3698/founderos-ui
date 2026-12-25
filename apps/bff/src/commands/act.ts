import { COMMANDS, CommandIdSchema, type AskReply, type CommandId, type Decision } from "@founderos/contract";
import { record } from "../journal.js";
import type { Deps } from "../routes/deps.js";
import { ASK_WORDS, classify, type Verdict } from "./policy.js";
import { HANDLERS, runCommand } from "./registry.js";

type Proposal = { commandId: string; args: Record<string, unknown> };
type Said = Pick<AskReply, "text" | "card">;

/** One spoken line per reversible act, said after it ran. */
function doneLine(id: CommandId, args: Record<string, unknown>, data: Record<string, unknown>, row?: Decision): string {
  const project = String(args.projectId ?? row?.projectId ?? "");
  const task = row?.taskId ?? String(args.taskId ?? args.decisionId ?? "");
  switch (id) {
    case "park":
      return `Parked ${task} on ${project}.`;
    case "rerun-ci":
      return `Re-ran CI on ${project}.`;
    case "take-default":
      return `Took the default on ${task}: ${row?.default ?? ""}.`;
    case "answer":
      return `Answered ${task}: ${String(args.text ?? "")}.`;
    case "later":
      return `Moved ${task} to later.`;
    case "build-now":
      return data.state === "already-running" ? `A build is already running on ${project}.` : `Started a build on ${project}.`;
    case "file-idea":
      return `Filed ${String(data.cardId ?? "it")} on ${String(data.projectId ?? project)}.`;
    default:
      return "Done.";
  }
}

/**
 * Claude proposes an act; this decides, by the founder's rule in `classify`, whether it runs now or waits for his yes.
 * Act: runs at once and says what was done in one line. Ask: today's card, read back with why it waits.
 * Claude never runs anything itself; the BFF does, through the same handlers and adapter calls as a tap.
 */
export async function actOrAsk(deps: Deps, p: Proposal, user: string, now: () => number = Date.now): Promise<Said | undefined> {
  const parsed = CommandIdSchema.safeParse(p.commandId);
  if (!parsed.success) return { text: `I couldn't do that: I don't know a command called ${p.commandId}. Nothing ran.` };
  const id = parsed.data;
  const def = COMMANDS[id];
  if (def.tier === 0) return undefined; // a read: Claude's own words already answer it
  const args = def.args.safeParse(p.args);
  if (!args.success) return { text: `I couldn't do that: ${args.error.issues.map((i) => `${i.path.join(".") || "args"} ${i.message}`).join("; ")}. Nothing ran.` };
  const a = args.data as Record<string, unknown>;

  let verdict: Verdict;
  let row: Decision | undefined;
  let info: { headSha: string; base: string } | undefined;
  try {
    if (id === "merge-pr" && deps.adapter.prInfo) info = await deps.adapter.prInfo(String(a.projectId), Number(a.pr));
    if (typeof a.decisionId === "string") row = (await deps.decisions.list()).find((d) => d.id === a.decisionId);
    verdict = classify({ command: id, prBase: info?.base, decision: row });
  } catch (err) {
    // allow-failopen: not fail-open; a failed lookup is spoken and nothing runs.
    return { text: `That didn't go through: ${(err as Error).message}.` };
  }

  if (verdict.kind === "ask") {
    if (def.tier < 2) return { text: `That one waits for you because ${ASK_WORDS[verdict.why]}. Answer it in Decide.` };
    const made = await runCommand(deps, { id, args: a, channel: "text" }, now, user);
    if (made.ok && made.result.status === "needs_tap" && made.result.cardId)
      return { text: `${made.result.card.summary}. I'm asking because ${ASK_WORDS[verdict.why]}. Yes?`, card: { card: made.result.card, cardId: made.result.cardId } };
    const why = made.ok ? `no card for ${id}` : made.error;
    console.error(`ask: no card for ${id} ${JSON.stringify(a)}: ${why}`);
    return { text: `I couldn't set that up as a confirmation: ${why}. Nothing will run on a yes.` };
  }

  try {
    if (id === "merge-pr") {
      if (!deps.adapter.mergePr || !info) return { text: "That didn't go through: merging is not available here." };
      await deps.adapter.mergePr(String(a.projectId), Number(a.pr), info.headSha);
      record(deps.journal, user, id, "text", a, now());
      return { text: `Merged PR ${String(a.pr)} to ${info.base} on ${String(a.projectId)}.` };
    }
    const out = await HANDLERS[id as keyof typeof HANDLERS](deps, a);
    if (!out.ok) return { text: `That didn't go through: ${out.error}.` };
    if (!out.replay) record(deps.journal, user, id, "text", a, now());
    return { text: doneLine(id, a, out.data, row) };
  } catch (err) {
    // allow-failopen: not fail-open; the failure is spoken and nothing else runs.
    console.error(`ask: ${id} failed: ${(err as Error).message}`);
    return { text: `That didn't go through: ${(err as Error).message}.` };
  }
}
