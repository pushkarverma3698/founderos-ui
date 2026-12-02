import { parseIntent } from "./intents.js";
import type { CommandId } from "./command.js";

export type TextCommand = { id: CommandId; args: Record<string, unknown> } | { id: undefined };

const READS: [CommandId, string[]][] = [
  ["brief", ["brief", "brief me", "the brief", "what happened", "what happened overnight", "catch me up", "catch up"]],
  ["status", ["status", "how is it going", "how are things", "how are we doing", "what is running", "whats running"]],
  ["waiting", ["waiting", "what is waiting", "whats waiting", "what needs me", "what needs me now", "what is blocked", "what do you need from me"]],
  ["release", ["is it promoted", "is it in prod", "is it in production", "what is in prod", "whats in prod", "what is in production", "release", "release line"]],
];
const LOOKUP = new Map(READS.flatMap(([id, list]) => list.map((p) => [p, id] as const)));

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

/**
 * Free text to a command id, or none. Pure and fixed: no model, no network.
 * It never picks a tier 2-3 command. Decision commands take their decisionId from the caller's args.
 */
export function parseCommandText(said: string): TextCommand {
  const read = LOOKUP.get(norm(said));
  if (read) return { id: read, args: {} };
  const intent = parseIntent(said);
  if (intent.kind === "default") return { id: "take-default", args: {} };
  if (intent.kind === "later") return { id: "later", args: {} };
  if (intent.kind === "answer") return { id: "answer", args: { text: intent.text } };
  return { id: undefined };
}
