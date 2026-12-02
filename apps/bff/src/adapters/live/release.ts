import type { CiState, Release } from "@founderos/contract";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** What the three GETs and the timer returned. `null` is a 404: no beta branch, or no deploy workflow. */
export type ReleaseInput = {
  compare: unknown;
  prs: unknown;
  deployRun: unknown;
  /** The open promotion PR's CI, read only when one exists. */
  promotionCi?: CiState;
  /** `systemctl show pr-automerge.timer -p NextElapseUSecRealtime --timestamp=unix` output. */
  nextRun: string | null;
  /** The sha a VPS deploy timer last installed, from its state file. Wins over `deployRun`. */
  deployed?: { sha: string; at: string } | null;
};

/** `NextElapseUSecRealtime=@1764690420` to an ISO time, or undefined when the timer has no next run. */
export function parseNextRun(out: string | null): string | undefined {
  const m = /=@?(\d{9,})\s*$/m.exec(out ?? "");
  return m ? new Date(Number(m[1]) * 1000).toISOString() : undefined;
}

/** Pure. No beta branch (compare is null) means no release line. Only a green promotion PR gets a next merge time, and only if it is still ahead of `now`. */
export function releaseLine({ compare, prs, deployRun, promotionCi, nextRun, deployed }: ReleaseInput, now: number): Release | undefined {
  if (!isRecord(compare) || typeof compare.ahead_by !== "number") return undefined;
  const out: Release = { aheadBy: compare.ahead_by };
  const isPromotion = (p: unknown): boolean =>
    isRecord(p) && typeof p.number === "number" && typeof p.html_url === "string" && isRecord(p.head) && typeof p.head.ref === "string" && (p.head.ref === "beta" || p.head.ref.startsWith("chore/promote"));
  const pr = (Array.isArray(prs) ? prs : []).find(isPromotion);
  if (isRecord(pr) && typeof pr.number === "number" && typeof pr.html_url === "string" && out.aheadBy > 0) {
    const ci = promotionCi ?? "none";
    out.promotionPr = { number: pr.number, url: pr.html_url, ci };
    const next = parseNextRun(nextRun);
    if (ci === "green" && next && Date.parse(next) > now) out.nextAutomergeAt = next;
  }
  if (deployed) {
    out.prod = { sha: deployed.sha, at: deployed.at };
    return out;
  }
  const runs = isRecord(deployRun) && Array.isArray(deployRun.workflow_runs) ? deployRun.workflow_runs : [];
  const run = runs[0];
  if (isRecord(run) && typeof run.head_sha === "string" && typeof run.updated_at === "string") out.prod = { sha: run.head_sha, at: run.updated_at };
  return out;
}
