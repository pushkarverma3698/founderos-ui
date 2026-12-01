import type { Decision, DecisionReason } from "@founderos/contract";
import type { TrackerRow } from "./tracker.js";

/** A decision id is "<project>:<T-n>", so it round-trips to the tracker row. */
export const decisionId = (project: string, task: string): string => `${project}:${task}`;
export function parseDecisionId(id: string): { project: string; task: string } | undefined {
  const m = /^([A-Za-z0-9][A-Za-z0-9._-]*):(T-\d+)$/.exec(id);
  return m?.[1] && m[2] ? { project: m[1], task: m[2] } : undefined;
}

const REASONS: [DecisionReason, RegExp][] = [
  ["money", /\b(pay|paid|cost|price|budget|spend|plan|subscription|invoice|bill)\w*|[$€₹]/i],
  ["secret", /\b(secret|token|api key|password|credential)s?\b/i],
  ["send", /\b(send|email|message|post|publish|announce|reply)\w*/i],
  ["personal", /\b(family|personal|phone number|address)\b/i],
  ["data", /\b(delete|migrat|drop|wipe|production data|schema)\w*/i],
  ["access", /\b(access|permission|invite|login|account)\b/i],
];
export const reasonOf = (text: string): DecisionReason => REASONS.find(([, re]) => re.test(text))?.[0] ?? "other";

const iso = (s: string | undefined, fallback: number): string => {
  const t = Date.parse(s ?? "");
  return new Date(Number.isNaN(t) ? fallback : t).toISOString();
};

/** The question is the blocker text without its "needs founder:" label. */
export function toDecision(project: string, row: TrackerRow, now: number): Decision {
  const question = (row.blocker ?? "").replace(/^needs founder:\s*/i, "").trim();
  return {
    id: decisionId(project, row.task ?? ""),
    projectId: project,
    taskId: row.task ?? "",
    title: row.title ?? "",
    question,
    default: (row.default ?? "").trim(),
    reason: reasonOf(`${row.title ?? ""} ${question}`),
    reversible: (row.reversible ?? "").toLowerCase() === "yes",
    askedAt: iso(row.asked || row.updated, now),
    status: "waiting",
  };
}
/** "none: ..." and empty mean the card has no default to take. */
export const hasDefault = (d: Decision): boolean => d.default !== "" && !/^none\b/i.test(d.default);
