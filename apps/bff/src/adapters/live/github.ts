import { parseProof, type CiState, type PrRef } from "@founderos/contract";
import type { Exec, LogOnce } from "./exec.js";
import { createGhClient, type GhClient } from "./gh-client.js";
import type { ReleaseInput } from "./release.js";

export type FailedRun = { id: number; name: string; url: string; branch: string; completedAt: string };
export type GreenRun = { name: string; branch: string };
export type OpenPr = PrRef & { openedAt: string };
export type MergedPr = PrRef & { mergedAt: string };
const FAILED = new Set(["failure", "timed_out", "cancelled", "action_required", "startup_failure"]);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
/** How old a cached read may be before it is asked again (with If-None-Match, so an unchanged answer costs nothing). */
export const TTL = { prs: 60_000, ci: 60_000, runs: 60_000, release: 5 * 60_000 } as const;
const MISSING_MS = 6 * 60 * 60_000; // a 404 (no beta branch, no deploy workflow) is asked again after 6 h

/**
 * `gh api` GETs as the running user, through one cached client (TTL + ETag, stale while GitHub's limit holds); a failure shows as "none"
 * (or no PRs), logged once. The merge path (prHead, merge, CI at the pinned head) reads live. The one write is `merge`, after his yes.
 */
export function createGithub(exec: Exec, logOnce: LogOnce, client: GhClient = createGhClient(exec)) {
  const get = (path: string, ttlMs: number): Promise<unknown> => client.get(path, ttlMs);
  const missing = new Map<string, number>();
  /** A 404 is an answer (no such branch or workflow): null, remembered for 6 h. Anything else (rate limit, network) throws. */
  async function getOr404(path: string, ttlMs: number): Promise<unknown> {
    if (Date.now() - (missing.get(path) ?? -Infinity) < MISSING_MS) return null;
    try {
      return await get(path, ttlMs);
    } catch (err) {
      const text = `${String((err as { stderr?: unknown }).stderr ?? "")} ${String(err)}`;
      if (/HTTP 404|Not Found/i.test(text)) {
        missing.set(path, Date.now());
        return null;
      }
      throw err;
    }
  }
  function ciOf(body: unknown): CiState {
    const runs = isRecord(body) && Array.isArray(body.check_runs) ? body.check_runs.filter(isRecord) : [];
    if (runs.length === 0) return "none";
    if (runs.some((r) => typeof r.conclusion === "string" && FAILED.has(r.conclusion))) return "red";
    return runs.every((r) => r.status === "completed") ? "green" : "none";
  }
  return {
    /** GitHub's rate limit if it holds now (the free rate_limit check, at most every 30 s), else null. */
    limit: () => client.limit(),
    /** True when an error is GitHub's rate limit. */
    isLimitError: (err: unknown) => client.isLimitError(err),
    /** The PR's head sha now, read live. Throws when the PR cannot be read, so no card is pinned to nothing. */
    async prHead(repo: string, pr: number): Promise<string> {
      const body = await client.live(`repos/${repo}/pulls/${pr}`);
      if (!isRecord(body) || !isRecord(body.head) || typeof body.head.sha !== "string") throw new Error(`gh: no head for ${repo}#${pr}`);
      return body.head.sha;
    },
    /** Head sha and base branch from the same read as prHead. Throws when the PR cannot be read. */
    async prRefs(repo: string, pr: number): Promise<{ headSha: string; base: string }> {
      const body = await client.live(`repos/${repo}/pulls/${pr}`);
      if (!isRecord(body) || !isRecord(body.head) || typeof body.head.sha !== "string" || !isRecord(body.base) || typeof body.base.ref !== "string") throw new Error(`gh: no head or base for ${repo}#${pr}`);
      return { headSha: body.head.sha, base: body.base.ref };
    },
    /** A merge commit (never squash), only at the head he heard read back: GitHub refuses if it moved. Returns the merge commit sha. */
    async merge(repo: string, pr: number, headSha: string): Promise<string> {
      await exec("gh", ["pr", "merge", String(pr), "-R", repo, "--merge", "--match-head-commit", headSha]);
      // allow-failopen: the merge has landed; a failed read after it (limit, timeout) must not report it as refused
      const body = await client.live(`repos/${repo}/pulls/${pr}`).catch(() => null);
      return isRecord(body) && typeof body.merge_commit_sha === "string" ? body.merge_commit_sha : headSha;
    },
    /** CI at the pinned head for a merge: live, and an unreadable answer throws instead of looking like "not green". */
    async liveCiState(repo: string, sha: string): Promise<CiState> {
      return ciOf(await client.live(`repos/${repo}/commits/${sha}/check-runs?per_page=100`));
    },
    async ciState(repo: string, base: string): Promise<CiState> {
      try {
        return ciOf(await get(`repos/${repo}/commits/${base}/check-runs?per_page=100`, TTL.ci));
      } catch (err) {
        // allow-failopen: CI is a hint on the card; an unreadable repo shows "none" instead of hiding the project
        logOnce(`ci:${repo}`, `gh check-runs ${repo}: ${String(err)}`);
        return "none";
      }
    },
    /**
     * The raw release data for a repo whose base is beta: compare main...beta, open PRs to main, the last good deploy run, and CI of the promotion PR if there is one.
     * 3 calls, 4 with a promotion PR; a repo with no beta branch (404) costs 1. Throws on any error that is not a 404, so the caller keeps its last answer.
     */
    async releaseInputs(repo: string, skipDeployRun = false): Promise<Omit<ReleaseInput, "nextRun" | "deployed">> {
      const compare = await getOr404(`repos/${repo}/compare/main...beta?per_page=1`, TTL.release);
      if (!isRecord(compare) || typeof compare.ahead_by !== "number") return { compare: null, prs: null, deployRun: null };
      const [prs, deployRun] = await Promise.all([get(`repos/${repo}/pulls?base=main&state=open&per_page=10`, TTL.release), skipDeployRun ? null : getOr404(`repos/${repo}/actions/workflows/deploy.yml/runs?branch=main&status=success&per_page=1`, TTL.release)]);
      const promo = (Array.isArray(prs) ? prs : []).find((p) => isRecord(p) && isRecord(p.head) && typeof p.head.sha === "string" && typeof p.head.ref === "string" && (p.head.ref === "beta" || p.head.ref.startsWith("chore/promote")));
      const sha = isRecord(promo) && isRecord(promo.head) && typeof promo.head.sha === "string" ? promo.head.sha : undefined;
      return { compare, prs, deployRun, ...(sha ? { promotionCi: await this.ciState(repo, sha) } : {}) };
    },
    /** Completed runs that ended red on any of `branches`, newest first. One call per repo whatever the branch count. Throws on an unreadable repo so the caller can retry next poll. */
    async failedRuns(repo: string, branches: string[]): Promise<FailedRun[]> {
      const body = await get(`repos/${repo}/actions/runs?status=completed&per_page=100`, TTL.runs);
      const runs = (isRecord(body) && Array.isArray(body.workflow_runs) ? body.workflow_runs : []).filter(isRecord);
      // A failure is cleared by a newer success of the same workflow on the same branch; skipped, cancelled and neutral runs clear nothing.
      const wf = (r: Record<string, unknown>): string => `${String(r.head_branch)}|${typeof r.workflow_id === "number" ? r.workflow_id : r.name}`;
      const at = (r: Record<string, unknown>): number => (typeof r.created_at === "string" ? Date.parse(r.created_at) : NaN);
      const newer = (a: Record<string, unknown>, b: Record<string, unknown>): boolean => (Number.isNaN(at(a)) || Number.isNaN(at(b)) ? Number(a.run_number) > Number(b.run_number) : at(a) > at(b));
      const greens = runs.filter((r) => r.conclusion === "success");
      const out: FailedRun[] = [];
      for (const r of runs) {
        if (typeof r.head_branch === "string" && branches.includes(r.head_branch) && typeof r.id === "number" && typeof r.conclusion === "string" && FAILED.has(r.conclusion) && r.conclusion !== "cancelled" && typeof r.html_url === "string" && typeof r.updated_at === "string") {
          if (greens.some((g) => wf(g) === wf(r) && newer(g, r))) continue;
          out.push({ id: r.id, name: typeof r.name === "string" ? r.name : "CI", url: r.html_url, branch: r.head_branch, completedAt: r.updated_at });
        }
      }
      return out;
    },
    /** Workflows whose newest completed run on one of `branches` succeeded. Shares the cached runs call with failedRuns. */
    async greenWorkflows(repo: string, branches: string[]): Promise<GreenRun[]> {
      const body = await get(`repos/${repo}/actions/runs?status=completed&per_page=100`, TTL.runs);
      const runs = (isRecord(body) && Array.isArray(body.workflow_runs) ? body.workflow_runs : []).filter(isRecord);
      const at = (r: Record<string, unknown>): number => (typeof r.created_at === "string" ? Date.parse(r.created_at) : NaN);
      const newest = new Map<string, Record<string, unknown>>();
      for (const r of runs) {
        if (typeof r.head_branch !== "string" || !branches.includes(r.head_branch) || typeof r.name !== "string") continue;
        if (r.conclusion !== "success" && !(typeof r.conclusion === "string" && FAILED.has(r.conclusion) && r.conclusion !== "cancelled")) continue;
        const k = `${r.head_branch}|${r.name}`;
        const cur = newest.get(k);
        if (!cur || at(r) > at(cur) || (Number.isNaN(at(r)) && Number(r.run_number) > Number(cur.run_number))) newest.set(k, r);
      }
      return [...newest.values()].filter((r) => r.conclusion === "success").map((r) => ({ name: String(r.name), branch: String(r.head_branch) }));
    },
    /** Open, non-draft PRs that no auto-merge will land: the ones waiting for a human. One call per repo; an unreadable repo gives none, logged once. */
    async openPrs(repo: string): Promise<OpenPr[]> {
      try {
        const body = await get(`repos/${repo}/pulls?state=open&per_page=50`, TTL.prs);
        const out: OpenPr[] = [];
        for (const p of Array.isArray(body) ? body : []) {
          if (isRecord(p) && p.draft !== true && !p.auto_merge && typeof p.number === "number" && typeof p.title === "string" && typeof p.html_url === "string" && typeof p.created_at === "string") {
            out.push({ number: p.number, title: p.title, url: p.html_url, openedAt: p.created_at });
          }
        }
        return out;
      } catch (err) {
        // allow-failopen: Needs you still lists every other source when one repo cannot be read
        logOnce(`open:${repo}`, `gh open pulls ${repo}: ${String(err)}`);
        return [];
      }
    },
    async mergedPrs(repo: string): Promise<MergedPr[]> {
      try {
        const body = await get(`repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=30`, TTL.prs);
        const out: MergedPr[] = [];
        for (const p of Array.isArray(body) ? body : []) {
          if (isRecord(p) && typeof p.number === "number" && typeof p.title === "string" && typeof p.html_url === "string" && typeof p.merged_at === "string") {
            out.push({ number: p.number, title: p.title, url: p.html_url, mergedAt: p.merged_at, proof: parseProof(typeof p.body === "string" ? p.body : "", p.html_url) });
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
