import type { AskFn } from "./types.js";

/** The mock adapter's answer: canned, no network. A line with "merge" proposes a merge so tests can see the confirm card. */
export const mockAsk: AskFn = async ({ text }) => {
  if (/\bmerge\b/i.test(text)) {
    return { say: "That needs your tap. I put the merge on a card.", confirm: { commandId: "merge-pr", args: { projectId: "lantern", pr: 41 }, summary: "Merge PR 41 on lantern" } };
  }
  return { say: "Lantern is green and two things are waiting on you. Nothing else is stuck." };
};
