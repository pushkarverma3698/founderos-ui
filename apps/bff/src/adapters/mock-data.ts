import type { CiState, Project, Proof, Release, Run, RunState } from "@founderos/contract";

const MIN = 60_000;

export const PROJECT_ROWS: ReadonlyArray<{ id: string; name: string; ciState: CiState }> = [
  { id: "lantern", name: "Lantern", ciState: "green" },
  { id: "harbor", name: "Harbor Billing", ciState: "red" },
  { id: "quill", name: "Quill Docs", ciState: "green" },
  { id: "tidewater", name: "Tidewater Ops", ciState: "green" },
  { id: "marrow", name: "Marrow Search", ciState: "red" },
  { id: "kestrel", name: "Kestrel Mobile", ciState: "none" },
  { id: "pinwheel", name: "Pinwheel Site", ciState: "green" },
];

type RunRow = {
  project: string;
  routine: string;
  startedMinAgo: number;
  durationMin: number | null;
  state: RunState;
  prs: ReadonlyArray<readonly [number, string] | readonly [number, string, "ok" | "gap" | "none"]>;
  ci: CiState;
};

const RUN_ROWS: ReadonlyArray<RunRow> = [
  { project: "lantern", routine: "nightly-build", startedMinAgo: 40, durationMin: 22, state: "ok", prs: [[41, "Add offline reading list", "ok"], [42, "Fix empty-state flicker", "gap"]], ci: "green" },
  { project: "lantern", routine: "nightly-build", startedMinAgo: 1500, durationMin: 18, state: "ok", prs: [[39, "Tag filter on the list view", "ok"]], ci: "green" },
  { project: "harbor", routine: "nightly-build", startedMinAgo: 95, durationMin: 31, state: "failed", prs: [[17, "Retry failed invoice exports", "none"]], ci: "red" },
  { project: "harbor", routine: "nightly-build", startedMinAgo: 1600, durationMin: 25, state: "ok", prs: [[16, "Round tax lines per item"]], ci: "green" },
  { project: "quill", routine: "nightly-build", startedMinAgo: 130, durationMin: 12, state: "ok", prs: [[88, "Keyboard shortcuts for headings"]], ci: "green" },
  { project: "quill", routine: "docs-sweep", startedMinAgo: 2900, durationMin: 9, state: "ok", prs: [], ci: "green" },
  { project: "tidewater", routine: "nightly-build", startedMinAgo: 210, durationMin: 27, state: "ok", prs: [[203, "Alert grouping by service", "gap"], [204, "Quieter on-call digest"]], ci: "green" },
  { project: "tidewater", routine: "nightly-build", startedMinAgo: 1700, durationMin: 4, state: "skipped", prs: [], ci: "green" },
  { project: "marrow", routine: "nightly-build", startedMinAgo: 260, durationMin: 35, state: "failed", prs: [], ci: "red" },
  { project: "marrow", routine: "reindex-check", startedMinAgo: 1400, durationMin: 14, state: "ok", prs: [[61, "Skip unchanged shards on reindex"]], ci: "green" },
  { project: "kestrel", routine: "nightly-build", startedMinAgo: 340, durationMin: 20, state: "ok", prs: [[9, "Splash screen on cold start"]], ci: "none" },
  { project: "kestrel", routine: "nightly-build", startedMinAgo: 1800, durationMin: 6, state: "skipped", prs: [], ci: "none" },
  { project: "pinwheel", routine: "nightly-build", startedMinAgo: 10, durationMin: null, state: "running", prs: [], ci: "green" },
  { project: "pinwheel", routine: "nightly-build", startedMinAgo: 1450, durationMin: 11, state: "ok", prs: [[33, "Smaller hero image"]], ci: "green" },
];

/** Invented release lines. Lantern has a green promotion PR; Harbor is ahead with none; Quill is level; the rest have no beta branch. */
function mockRelease(id: string, now: number): Release | undefined {
  const prod = (sha: string, hoursAgo: number) => ({ sha, at: new Date(now - hoursAgo * 60 * MIN).toISOString() });
  if (id === "lantern") {
    const next = new Date(now + 90 * MIN);
    next.setUTCSeconds(0, 0);
    return { aheadBy: 4, promotionPr: { number: 44, url: "https://example.invalid/lantern/pull/44", ci: "green" }, nextAutomergeAt: next.toISOString(), prod: prod("100efb92c0de", 16) };
  }
  if (id === "harbor") return { aheadBy: 2, prod: prod("7ac91d03beef", 70) };
  if (id === "quill") return { aheadBy: 0, prod: prod("5be20a41cafe", 30) };
  return undefined;
}

export function buildProjects(now: number = Date.now()): Project[] {
  return PROJECT_ROWS.map((p) => ({
    ...(mockRelease(p.id, now) ? { release: mockRelease(p.id, now) } : {}),
    id: p.id,
    name: p.name,
    repo: `example-org/${p.id}`,
    decisionsWaiting: 0,
    ciState: p.ciState,
  }));
}

/** Invented proof for the mock Brief: one PR per badge. */
function mockProof(kind: "ok" | "gap" | "none", url: string): Proof {
  const checksUrl = `${url}/checks`;
  if (kind === "none") return { status: "none", verified: [], notVerified: [], checksUrl };
  const verified = ["pnpm test: all passed", "pnpm e2e: screenshots checked"];
  return kind === "ok" ? { status: "verified", verified, notVerified: [], checksUrl } : { status: "not-verified", verified, notVerified: ["Real Android Auto head unit: not tried", "Slow network: not tried"], checksUrl };
}

export function buildRuns(now: number): Run[] {
  return RUN_ROWS.map((r, i) => {
    const started = now - r.startedMinAgo * MIN;
    return {
      id: `run-${String(i + 1).padStart(3, "0")}`,
      projectId: r.project,
      routine: r.routine,
      startedAt: new Date(started).toISOString(),
      ...(r.durationMin === null ? {} : { endedAt: new Date(started + r.durationMin * MIN).toISOString() }),
      state: r.state,
      prs: r.prs.map(([number, title, kind]) => {
        const url = `https://example.invalid/${r.project}/pull/${number}`;
        return { number, title, url, proof: mockProof(kind ?? "ok", url) };
      }),
      ci: r.ci,
    };
  });
}
