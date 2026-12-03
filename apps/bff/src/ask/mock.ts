import type { AskFn } from "./types.js";

/** The mock adapter's answer: canned, no network. "merge" proposes PR 41 (to beta), "promote" PR 44 (to main); with one waiting, "yes" or "no" answers it. */
export const mockAsk: AskFn = async ({ text, waitingOn }) => {
  if (waitingOn && /^\s*(yes|yeah|yep|do it)\b/i.test(text)) return { say: "Doing it.", answer: "yes" };
  if (waitingOn && /^\s*(no|nope|cancel|stop)\b/i.test(text)) return { say: "Okay, I won't.", answer: "no" };
  if (/\bpromote\b/i.test(text)) {
    return { say: "Promoting lantern.", confirm: { commandId: "merge-pr", args: { projectId: "lantern", pr: 44 }, summary: "Merge PR 44 on lantern" } };
  }
  if (/\bmerge\b/i.test(text)) {
    return { say: "Merging PR 41 on lantern.", confirm: { commandId: "merge-pr", args: { projectId: "lantern", pr: 41 }, summary: "Merge PR 41 on lantern" } };
  }
  return { say: "Lantern is green and two things are waiting on you. Nothing else is stuck." };
};
