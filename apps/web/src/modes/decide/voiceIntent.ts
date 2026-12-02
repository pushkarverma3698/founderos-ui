import type { Decision } from "@founderos/contract";
import type { Intent } from "../../voice/intents.js";
import { detailLines, isGated } from "./describe.js";
import type { Choice } from "./useDecisions.js";

export type VoiceAction = { kind: "choose"; choice: Choice; text?: string } | { kind: "undo" } | { kind: "say"; text: string };

export const GATED_SAY = "That one needs your thumb. Use the buttons.";
export const HINT_SAY = "Say take the default, later, answer and your words, undo, or read it again.";

/** The whole question as it is spoken: the headline, then the default and the reason. */
export function spokenCard(card: Decision, now: number): string {
  return [card.question, ...detailLines(card, now).slice(1)].map((s) => s.replace(/\.?$/, ".")).join(" ");
}

/** Turn a spoken intent into an action on the front card. Gated rows get buttons only, as with a swipe. */
export function decideVoice(card: Decision | undefined, intent: Intent, canUndo: boolean, now: number): VoiceAction {
  if (intent.kind === "undo") return canUndo ? { kind: "undo" } : { kind: "say", text: "There is nothing to undo." };
  if (intent.kind === "none") return { kind: "say", text: HINT_SAY };
  if (!card) return { kind: "say", text: "Nothing needs you." };
  if (intent.kind === "repeat") return { kind: "say", text: spokenCard(card, now) };
  if (isGated(card)) return { kind: "say", text: GATED_SAY };
  if (intent.kind === "later") return { kind: "choose", choice: "later" };
  if (intent.kind === "answer") return { kind: "choose", choice: "answer", text: intent.text };
  if (!card.default) return { kind: "say", text: "There is no default for this one." };
  return { kind: "choose", choice: "default" };
}
