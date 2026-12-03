import type { GithubLimit } from "../adapters/types.js";

const MIN = 60_000;

/** "under a minute", "1 minute", "12 minutes", "3 hours": said aloud, so no clock or time zone. */
function span(ms: number): string {
  if (ms < MIN) return "under a minute";
  const m = Math.round(ms / MIN);
  if (m < 90) return m === 1 ? "1 minute" : `${m} minutes`;
  const h = Math.round(m / 60);
  return `${h} hours`;
}

/** The sentence that opens the answer while GitHub's limit holds. */
export function limitLine(limit: GithubLimit, now: number): string {
  if (limit.dataFrom) return `GitHub limit reached, data from ${span(now - Date.parse(limit.dataFrom))} ago.`;
  if (limit.resetAt) return `GitHub limit reached, no GitHub data until it resets in ${span(Math.max(0, Date.parse(limit.resetAt) - now))}.`;
  return "GitHub limit reached, no GitHub data right now.";
}

/** What Claude is told before the founder's line, so it does not run gh into the limit and answer half. */
export function limitNote(limit: GithubLimit, now: number): string {
  const reset = limit.resetAt ? ` It resets in ${span(Math.max(0, Date.parse(limit.resetAt) - now))}.` : "";
  return `Note: the GitHub API limit is reached.${reset} Do not run gh commands: they will fail. Answer from the tracker and the brain, and if he asks about PRs or CI, say GitHub data is not available right now.`;
}
