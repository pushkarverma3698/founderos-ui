import type { IdeaType } from "@founderos/contract";

/** A project as the tracker names it. `name` may differ from `id` (the mock has display names). */
export type ProjectRef = { id: string; name: string };

/** Extra words that point at a project, by project id. Plain phrases, matched on word boundaries. */
const ALIASES: Readonly<Record<string, readonly string[]>> = {
  "agent-setup": ["agent setup", "routines", "routine", "sudoers"],
  "bh-client": ["bachelor house", "bh client"],
  "bh-morning": ["bh morning", "morning"],
  "founderos-app": ["founderos app", "the app", "telegram"],
  "founderos-jobs": ["jobs", "job search", "job hunt", "jobhunt", "apply"],
  "founderos-ui": ["this app", "ui", "brief", "decide", "watch", "ask mode"],
  "oplify-api": ["oplify backend", "webhook", "endpoint"],
  "oplify-app": ["oplify dashboard", "oplify frontend"],
};

const GENERIC = new Set(["app", "api", "client", "the", "and", "for", "docs", "site", "web", "mobile"]);

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const has = (haystack: string, phrase: string): boolean => phrase !== "" && ` ${haystack} `.includes(` ${phrase} `);

/** Score: whole name or id 10, alias 6, each name word 3 (1 for generic words like "app"). */
export function scoreProject(text: string, p: ProjectRef): number {
  const t = norm(text);
  let score = 0;
  for (const full of new Set([norm(p.id), norm(p.name)])) if (has(t, full)) score += 10;
  for (const alias of ALIASES[p.id] ?? []) if (has(t, norm(alias))) score += 6;
  for (const word of new Set([...norm(p.id).split(" "), ...norm(p.name).split(" ")])) {
    if (word.length >= 3 && has(t, word)) score += GENERIC.has(word) ? 1 : 3;
  }
  return score;
}

/** Picks the best-scoring project; ties go to the earlier one. No hit at all: the first project, `matched: false`. */
export function classifyProject(text: string, projects: readonly ProjectRef[]): { projectId: string; matched: boolean } {
  let best: { id: string; score: number } | undefined;
  for (const p of projects) {
    const score = scoreProject(text, p);
    if (score > 0 && (!best || score > best.score)) best = { id: p.id, score };
  }
  if (best) return { projectId: best.id, matched: true };
  const first = projects[0];
  if (!first) throw new Error("no projects to file into");
  return { projectId: first.id, matched: false };
}

const RULES: ReadonlyArray<readonly [IdeaType, RegExp]> = [
  ["bug", /\b(bug|broken|breaks?|crash(es|ed|ing)?|fails?|failing|failed|error|regression|wrong|not working|doesn'?t work|stuck|freezes?|blank)\b/],
  ["chore", /\b(upgrade|bump|rename|dependenc(y|ies)|lint|cleanup|clean up|housekeeping|remove unused|delete old|migrate|ci config|renew)\b/],
  ["improvement", /\b(improve|faster|slower|speed up|better|polish|simplif(y|ied)|tidy|nicer|smoother|tweak|clearer|easier|reduce)\b/],
  ["feature", /\b(add|new|build|support|allow|let me|want|create|need|needs|show|should be able)\b/],
];

/** First matching rule wins: bug, chore, improvement, feature. No match is a feature. */
export function classifyType(text: string): IdeaType {
  const t = text.toLowerCase();
  for (const [type, re] of RULES) if (re.test(t)) return type;
  return "feature";
}

const DONE: Record<IdeaType, string> = {
  feature: "It works end to end on the real path, and a test covers it.",
  bug: "The problem no longer happens, and a test fails without the fix.",
  improvement: "The change is visible on the real path, and nothing else moves.",
  chore: "The change is merged and CI is green, with no behavior change.",
};

/** The title is the first sentence, one line, at most 80 characters. */
export function titleFor(text: string): string {
  const one = text.trim().split(/\r?\n/)[0] ?? "";
  const sentence = one.split(/(?<=[.!?])\s/)[0] ?? one;
  const words = sentence.replace(/[.!?]+$/, "").trim();
  return words.length <= 80 ? words : `${words.slice(0, 79).trimEnd()}…`;
}

/** The whole preview, pure: no I/O, no model. */
export function draftIdea(text: string, projects: readonly ProjectRef[]) {
  const { projectId, matched } = classifyProject(text, projects);
  const type = classifyType(text);
  return { projectId, matched, type, card: { title: titleFor(text), why: text.trim(), doneWhen: DONE[type] } };
}

/** The card text the tracker stores as notes. */
export const notesFor = (card: { why: string; doneWhen: string }): string => `Why: ${card.why.trim()}\nDone when: ${card.doneWhen.trim()}`;
