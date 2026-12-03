import { parseProof, type CiState, type PrRef } from "@founderos/contract";
import type { Exec, LogOnce } from "./exec.js";
import type { ReleaseInput } from "./release.js";

export type FailedRun = { id: number; name: string; url: string; branch: string; completedAt: string };
export type OpenPr = PrRef & { openedAt: string };
export type MergedPr = PrRef & { mergedAt: string };
const FAILED = new Set(["failure", "timed_out", "cancelled", "action_required", "startup_failure"]);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** `gh api` GETs as the running user; a failure shows as "none" (or no PRs), logged once. The one write is `merge`, after his yes. */
export function createGithub(exec: Exec, logOnce: LogOnce) {
  async function get(path: string): Promise<unknown> {
    return JSON.parse(await exec("gh", ["api", path]));
  }
  /** A 404 is an answer (no such branch or workflow): null. Anything else (rate limit, network) throws. */
  async function getOr404(path: string): Promise<unknown> {
    try {
      return await get(path);
    } catch (err) {
      const text = `${String((err as { stderr?: unknown }).stderr ?? "")} ${String(err)}`;
      if (/HTTP 404|Not Found/i.test(text)) return null;
      throw err;
    }
  }
  return {
    /** The PR's head sha now. Throws when the PR cannot be read, so no card is pinned to nothing. */
    async prHead(repo: string, pr: number): Promise<string> {
      const body = await get(`repos/${repo}/pulls/${pr}`);
      if (!isRecord(body) || !isRecord(body.head) || typeof body.head.sha !== "string") throw new Error(`gh: no head for ${repo}#${pr}`);
      return body.head.sha;
    },
    /** Head sha and base branch from the same read as prHead. Throws when the PR cannot be read. */
    async prRefs(repo: string, pr: number): Promise<{ headSha: string; base: string }> {
      const body = await get(`repos/${repo}/pulls/${pr}`);
      if (!isRecord(body) || !isRecord(body.head) || typeof body.head.sha !== "string" || !isRecord(body.base) || typeof body.base.ref !== "string") throw new Error(`gh: no head or base for ${repo}#${pr}`);
      return { headSha: body.head.sha, base: body.base.ref };
    },
    /** A merge commit (never squash), only at the head he heard read back: GitHub refuses if it moved. Returns the merge commit sha. */
    async merge(repo: string, pr: number, headSha: string): Promise<string> {
      await exec("gh", ["pr", "merge", String(pr), "-R", repo, "--merge", "--match-head-commit", headSha]);
      const body = await get(`repos/${repo}/pulls/${pr}`);
      return isRecord(body) && typeof body.merge_commit_sha === "string" ? body.merge_commit_sha : headSha;
    },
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
    /**
     * The raw release data for a repo whose base is beta: compare main...beta, open PRs to main, the last good deploy run, and CI of the promotion PR if there is one.
     * 3 calls, 4 with a promotion PR; a repo with no beta branch (404) costs 1. Throws on any error that is not a 404, so the caller keeps its last answer.
     */
    async releaseInputs(repo: string, skipDeployRun = false): Promise<Omit<ReleaseInput, "nextRun" | "deployed">> {
      const compare = await getOr404(`repos/${repo}/compare/main...beta?per_page=1`);
      if (!isRecord(compare) || typeof compare.ahead_by !== "number") return { compare: null, prs: null, deployRun: null };
      const [prs, deployRun] = await Promise.all([get(`repos/${repo}/pulls?base=main&state=open&per_page=10`), skipDeployRun ? null : getOr404(`repos/${repo}/actions/workflows/deploy.yml/runs?branch=main&status=success&per_page=1`)]);
      const promo = (Array.isArray(prs) ? prs : []).find((p) => isRecord(p) && isRecord(p.head) && typeof p.head.sha === "string" && typeof p.head.ref === "string" && (p.head.ref === "beta" || p.head.ref.startsWith("chore/promote")));
      const sha = isRecord(promo) && isRecord(promo.head) && typeof promo.head.sha === "string" ? promo.head.sha : undefined;
      return { compare, prs, deployRun, ...(sha ? { promotionCi: await this.ciState(repo, sha) } : {}) };
    },
    /** Completed runs that ended red on any of `branches`, newest first. One call per repo whatever the branch count. Throws on an unreadable repo so the caller can retry next poll. */
    async failedRuns(repo: string, branches: string[]): Promise<FailedRun[]> {
      const body = await get(`repos/${repo}/actions/runs?status=completed&per_page=100`);
      const out: FailedRun[] = [];
      for (const r of isRecord(body) && Array.isArray(body.workflow_runs) ? body.workflow_runs : []) {
        if (isRecord(r) && typeof r.head_branch === "string" && branches.includes(r.head_branch) && typeof r.id === "number" && typeof r.conclusion === "string" && FAILED.has(r.conclusion) && r.conclusion !== "cancelled" && typeof r.html_url === "string" && typeof r.updated_at === "string") {
          out.push({ id: r.id, name: typeof r.name === "string" ? r.name : "CI", url: r.html_url, branch: r.head_branch, completedAt: r.updated_at });
        }
      }
      return out;
    },
    /** Open, non-draft PRs that no auto-merge will land: the ones waiting for a human. One call per repo; an unreadable repo gives none, logged once. */
    async openPrs(repo: string): Promise<OpenPr[]> {
      try {
        const body = await get(`repos/${repo}/pulls?state=open&per_page=50`);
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
        const body = await get(`repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=30`);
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
