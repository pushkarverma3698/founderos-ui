import { parseCommandText } from "./command-text.js";
import type { CommandId } from "./command.js";

export type Route = { kind: "command"; id: CommandId; args: Record<string, unknown> } | { kind: "idea"; text: string } | { kind: "ask" };

const IDEA = /^\s*(?:idea\s*:|add\s+(?:a\s+)?task\b[\s:,-]*|later\s*:)\s*(.*)$/is;
const NEEDS_DECISION: ReadonlySet<CommandId> = new Set(["take-default", "later", "answer"]);

/**
 * Where a spoken or typed line goes. Pure, so the split is tested without a browser.
 * A fixed command runs as before; an idea prefix opens the idea flow; everything else is a question for /api/ask.
 * A decision command (take the default, later, answer) needs a decision in hand; without one it is just a question.
 */
export function routeSaid(said: string, ctx: { decisionId?: string } = {}): Route {
  const parsed = parseCommandText(said);
  if (parsed.id) {
    if (!NEEDS_DECISION.has(parsed.id)) return { kind: "command", id: parsed.id, args: parsed.args };
    if (ctx.decisionId) return { kind: "command", id: parsed.id, args: { ...parsed.args, decisionId: ctx.decisionId } };
    return { kind: "ask" };
  }
  const idea = IDEA.exec(said)?.[1]?.trim();
  return idea ? { kind: "idea", text: idea } : { kind: "ask" };
}
