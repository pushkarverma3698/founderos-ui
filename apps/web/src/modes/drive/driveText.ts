import type { Decision } from "@founderos/contract";
import { isGated, reasonText } from "../decide/describe.js";
import type { Choice } from "../decide/useDecisions.js";

export const GATED_DRIVE_SAY = "This one is for the screen.";
/** Undo stays open this long after an answer; the BFF holds the write for the same time. */
export const UNDO_MS = 10_000;

export function driveGated(card: Pick<Decision, "reason" | "kind">): boolean {
  return isGated(card);
}

/** What is read aloud for a row: the question and its default; a gated row is read and left for the screen. */
export function driveCardText(card: Decision): string {
  if (isGated(card)) return `${card.question} ${reasonText(card.reason)} ${GATED_DRIVE_SAY}`;
  return `${card.question} ${card.default ? `Default: ${card.default}.` : "There is no default."}`;
}

const tag = (c: Pick<Decision, "projectId" | "taskId">): string => `${c.projectId} ${c.taskId}`;

export function chosenText(choice: Choice, card: Decision): string {
  if (choice === "default") return `Took the default for ${tag(card)}`;
  if (choice === "later") return `Snoozed ${tag(card)} for 4 hours`;
  if (choice === "done") return `Marked ${tag(card)} done`;
  if (choice === "cant") return `Noted you can't do ${tag(card)}`;
  return `Sent your answer for ${tag(card)}`;
}

export function undoneText(card: Decision): string {
  return `Undone for ${tag(card)}`;
}
