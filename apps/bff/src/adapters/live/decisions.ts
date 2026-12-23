import type { Decision, DecisionReason } from "@founderos/contract";
import type { TrackerRow } from "./tracker.js";
import { isTodo, redact, todoFields } from "./todo.js";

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

/** A row whose blocker is empty or is exactly the text `tracker` generates ("waits on a decision (...)" or "no acceptance criteria", then "; answer with tracker unblock T-n --note '...'") carries no question. The gate is a Python repr (one quoted string), the note is one quoted string. Anchored both ends so a real question that merely starts with or mentions those words still shows. */
const PLACEHOLDER = /^(?:(?:waits on a decision(?: \((?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")\))?|no acceptance criteria)(?:; answer with tracker unblock T-\d+ --note '[^']*')?|waiting on a decision|needs the founder)\.?$/i;
const NOTE_JUNK = /^(none|n\/a|-)\.?$/i;

/** The question and default written in the row's `Decisions:` note, when the blocker has none. */
function fromNotes(notes: string): { question: string; default: string } | undefined {
  const line = /^Decisions:[ \t]*(.*)$/im.exec(notes)?.[1]?.trim() ?? "";
  const [q = "", d = ""] = line.split(/\s*\bDefault:\s*/i);
  const question = q.trim();
  return question && !NOTE_JUNK.test(question) ? { question, default: d.trim() } : undefined;
}

/** One row for the founder, or undefined when it has no real question anywhere (it goes to the "fix these questions" item). */
export function toDecision(project: string, row: TrackerRow, now: number): Decision | undefined {
  let question = (row.blocker ?? "").replace(/^needs founder:\s*/i, "").trim();
  let dflt = (row.default ?? "").trim();
  if (!question || PLACEHOLDER.test(question)) {
    const note = fromNotes(row.notes ?? "");
    if (!note) return undefined;
    question = note.question;
    if (!dflt) dflt = note.default;
  }
  const todo = isTodo(question, row.notes ?? "") ? todoFields(question, row.notes ?? "") : undefined;
  if (todo) question = redact(question.replace(/\bkind=todo\b/i, "").trim());
  return {
    ...todo,
    id: decisionId(project, row.task ?? ""),
    projectId: project,
    taskId: row.task ?? "",
    title: todo ? redact(row.title ?? "") : (row.title ?? ""),
    question,
    default: dflt,
    reason: reasonOf(`${row.title ?? ""} ${question}`),
    reversible: (row.reversible ?? "").toLowerCase() === "yes",
    askedAt: iso(row.asked || row.updated, now),
    status: "waiting",
  };
}

export const FIX_QUESTIONS_ID = "fix-questions";
/** One item naming every row that has no real question, so none is lost and none shows a placeholder as its question. */
export function fixQuestionsItem(rows: { project: string; task: string; askedAt: string }[]): Decision | undefined {
  if (rows.length === 0) return undefined;
  const names = rows.map((r) => `${r.project} ${r.task}`).join(", ");
  return {
    id: FIX_QUESTIONS_ID,
    projectId: "agents",
    taskId: "fix-questions",
    title: `${rows.length} waiting ${rows.length === 1 ? "row has" : "rows have"} no question`,
    question: `These rows wait on you but state no question: ${names}. Each needs a plain question written on its card.`,
    default: "",
    reason: "other",
    reversible: true,
    askedAt: rows.map((r) => r.askedAt).sort()[0] ?? new Date(0).toISOString(),
    status: "waiting",
    kind: "fix-questions",
  };
}
