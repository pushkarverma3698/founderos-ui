import type { CiState, PrRef } from "@founderos/contract";
import type { Exec, LogOnce } from "./exec.js";

export type FailedRun = { id: number; name: string; url: string; branch: string; completedAt: string };
export type MergedPr = PrRef & { mergedAt: string };
const FAILED = new Set(["failure", "timed_out", "cancelled", "action_required", "startup_failure"]);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Read-only `gh api` GETs as the running user. A failure shows as "none" (or no PRs), logged once. */
export function createGithub(exec: Exec, logOnce: LogOnce) {
  async function get(path: string): Promise<unknown> {
    return JSON.parse(await exec("gh", ["api", path]));
  }
  return {
    async ciState(repo: string, base: string): Promise<CiState> {
      try {
        const body = await get(`repos/${repo}/commits/${base}/check-runs?per_page=100`);
        const runs = isRecord(body) && Array.isArray(body.check_runs) ? body.check_runs.filter(isRecord) : [];
        if (runs.length === 0) return "none";
        if (runs.some((r) => typeof r.conclusion === "string" && FAILED.has(r.conclusion))) return "red";
        return runs.every((r) => r.status === "completed") ? "green" : "none";
      } catch (err) {
        // allow-failopen: CI is a hint on the card; an unreadable repo shows "none" instead of hiding the project
        logOnce(`ci:${repo}`, `gh check-runs ${repo}: ${String(err)}`);
        return "none";
      }
    },
    /** Completed runs on one branch that ended red, newest first. Throws on an unreadable repo so the caller can retry next poll. */
    async failedRuns(repo: string, branch: string): Promise<FailedRun[]> {
      const body = await get(`repos/${repo}/actions/runs?branch=${encodeURIComponent(branch)}&status=completed&per_page=30`);
      const out: FailedRun[] = [];
      for (const r of isRecord(body) && Array.isArray(body.workflow_runs) ? body.workflow_runs : []) {
        if (isRecord(r) && typeof r.id === "number" && typeof r.conclusion === "string" && FAILED.has(r.conclusion) && r.conclusion !== "cancelled" && typeof r.html_url === "string" && typeof r.updated_at === "string") {
          out.push({ id: r.id, name: typeof r.name === "string" ? r.name : "CI", url: r.html_url, branch, completedAt: r.updated_at });
        }
      }
      return out;
    },
    async mergedPrs(repo: string): Promise<MergedPr[]> {
      try {
        const body = await get(`repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=30`);
        const out: MergedPr[] = [];
        for (const p of Array.isArray(body) ? body : []) {
          if (isRecord(p) && typeof p.number === "number" && typeof p.title === "string" && typeof p.html_url === "string" && typeof p.merged_at === "string") {
            out.push({ number: p.number, title: p.title, url: p.html_url, mergedAt: p.merged_at });
          }
        }
        return out;
      } catch (err) {
        // allow-failopen: runs still list without their PRs when gh cannot read the repo
        logOnce(`prs:${repo}`, `gh pulls ${repo}: ${String(err)}`);
        return [];
      }
    },
  };
}
export type Github = ReturnType<typeof createGithub>;
