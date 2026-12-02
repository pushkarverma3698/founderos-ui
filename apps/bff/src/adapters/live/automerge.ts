import type { Decision } from "@founderos/contract";
import type { Exec, LogOnce } from "./exec.js";

/** Hourly pr-automerge runs refuse a PR a few times while CI settles. It is stuck once refusals span this long. */
export const MIN_STUCK_MS = 2 * 60 * 60_000;
/** The last refusal must be this recent: after a merge or close the PR stops appearing in the journal. */
export const FRESH_MS = 2.5 * 60 * 60_000;

const LINE = /^(\S+)\s+\S+\s+pr-automerge\[\d+\]: pr-automerge: ([\w.-]+)\/([\w.-]+)#(\d+): (.*)$/;
export const JOURNAL_ARGS = ["-u", "pr-automerge", "--since", "-2 days", "--no-pager", "-q", "-o", "short-iso"] as const;

type Entry = { at: number; owner: string; repo: string; pr: number; text: string };

/** A refusal is a line saying why it did not merge. "draft", "merged ..." and anything else clears the streak. */
const isRefusal = (text: string): boolean => /^(merge state |checks not all green|green but )/.test(text);

function parse(journal: string): Entry[] {
  const out: Entry[] = [];
  for (const line of journal.split("\n")) {
    const m = LINE.exec(line.trim());
    if (!m) continue;
    // short-iso prints +0000; Date.parse wants +00:00.
    const at = Date.parse((m[1] as string).replace(/([+-]\d\d)(\d\d)$/, "$1:$2"));
    if (Number.isNaN(at)) continue;
    out.push({ at, owner: m[2] as string, repo: m[3] as string, pr: Number(m[4]), text: (m[5] as string).trim() });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Plain words for the refusal, and what to do about it. */
export function explain(text: string, pr: number): { why: string; fix: string } {
  const body = /body lacks: ([^.]+)\./.exec(text);
  if (body) return { why: `Its description is missing the "${body[1]}" line.`, fix: `Fix the PR body: add the "${body[1]}" line` };
  const state = /^merge state (\w+)/.exec(text)?.[1];
  if (state === "UNSTABLE") return { why: "A check on it is failing.", fix: "Re-run the failing check, or close the PR if it is stale" };
  if (state === "BEHIND") return { why: "It is behind its base branch.", fix: "Update the branch from its base" };
  if (state === "DIRTY") return { why: "It conflicts with its base branch.", fix: "Resolve the conflict, or close the PR" };
  if (/^checks not all green/.test(text)) return { why: "Its checks have not all passed.", fix: "Look at the failing check, then fix or close the PR" };
  return { why: `pr-automerge said: ${text.slice(0, 160)}`, fix: `Open PR #${pr} and decide` };
}

/** PRs whose latest pr-automerge lines are an unbroken run of refusals lasting MIN_STUCK_MS. Oldest first. */
export function stuckPrs(journal: string, now: number): Decision[] {
  const last = new Map<string, { since: number; at: number; e: Entry }>();
  for (const e of parse(journal)) {
    const key = `${e.owner}/${e.repo}#${e.pr}`;
    if (!isRefusal(e.text)) {
      last.delete(key);
      continue;
    }
    last.set(key, { since: last.get(key)?.since ?? e.at, at: e.at, e });
  }
  const out: Decision[] = [];
  for (const { since, at, e } of last.values()) {
    if (now - at > FRESH_MS || at - since < MIN_STUCK_MS) continue;
    const { why, fix } = explain(e.text, e.pr);
    out.push({
      id: `pr-${e.repo}-${e.pr}`,
      projectId: e.repo,
      taskId: `PR #${e.pr}`,
      title: `PR #${e.pr} is stuck`,
      question: `PR #${e.pr} on ${e.repo} will not merge. ${why}`,
      default: fix,
      reason: "other",
      reversible: true,
      askedAt: new Date(since).toISOString(),
      status: "waiting",
      kind: "stuck-pr",
      url: `https://github.com/${e.owner}/${e.repo}/pull/${e.pr}`,
    });
  }
  return out.sort((a, b) => a.askedAt.localeCompare(b.askedAt));
}

/** Reads the pr-automerge journal. An unreadable journal (a Mac, no access) shows no stuck PRs and logs once. */
export function createAutomerge(exec: Exec, logOnce: LogOnce) {
  return {
    async stuck(now: number): Promise<Decision[]> {
      try {
        return stuckPrs(await exec("journalctl", JOURNAL_ARGS), now);
      } catch (err) {
        // allow-failopen: stuck PRs are extra items; Decide still lists the tracker rows without them
        logOnce("automerge", `pr-automerge journal: ${String(err)}`);
        return [];
      }
    },
  };
}
