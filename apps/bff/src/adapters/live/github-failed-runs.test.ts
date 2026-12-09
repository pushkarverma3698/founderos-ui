import { describe, expect, it } from "vitest";
import type { GhClient } from "./gh-client.js";
import { createGithub } from "./github.js";

type Run = { id: number; name: string; workflow_id?: number; head_branch: string; conclusion: string; created_at?: string; run_number: number };
const run = (id: number, o: Partial<Run> = {}): Run => ({ id, name: "Staging E2E", workflow_id: 7, head_branch: "beta", conclusion: "failure", created_at: "2026-12-04T04:00:00Z", run_number: id, ...o });
const failed = async (runs: Run[], branches = ["beta"]) => {
  const get: GhClient["get"] = async () => ({ workflow_runs: runs.map((r) => ({ ...r, html_url: `https://example.invalid/runs/${r.id}`, updated_at: "2026-12-04T06:00:00Z" })) });
  const client: GhClient = { get, live: async () => ({}), limit: async () => null, isLimitError: () => false };
  return (await createGithub(async () => "", () => undefined, client).failedRuns("o/r", branches)).map((r) => r.id);
};

describe("failedRuns: a later green run clears the alert", () => {
  it("drops a failure when a newer run of the same workflow on the branch succeeded", async () => {
    expect(await failed([run(2, { conclusion: "success", created_at: "2026-12-04T05:00:00Z" }), run(1)])).toEqual([]);
    expect(await failed([run(1), run(2, { conclusion: "success", created_at: "2026-12-04T05:00:00Z" })])).toEqual([]);
  });
  it("keeps a lone failure", async () => {
    expect(await failed([run(1)])).toEqual([1]);
  });
  it("keeps a failure that is newer than the success", async () => {
    expect(await failed([run(1, { conclusion: "success", created_at: "2026-12-04T03:00:00Z" }), run(2)])).toEqual([2]);
  });
  it("a success on main does not hide a beta failure", async () => {
    expect(await failed([run(2, { head_branch: "main", conclusion: "success", created_at: "2026-12-04T05:00:00Z" }), run(1)], ["beta", "main"])).toEqual([1]);
  });
  it("a different workflow's success does not hide it", async () => {
    expect(await failed([run(2, { name: "Lint", workflow_id: 8, conclusion: "success", created_at: "2026-12-04T05:00:00Z" }), run(1)])).toEqual([1]);
  });
  it("skipped, cancelled and neutral runs do not replace a failure", async () => {
    for (const conclusion of ["skipped", "cancelled", "neutral"]) expect(await failed([run(2, { conclusion, created_at: "2026-12-04T05:00:00Z" }), run(1)])).toEqual([1]);
  });
  it("falls back to name and run_number when workflow_id or created_at is missing", async () => {
    const a = { ...run(1), workflow_id: undefined, created_at: undefined };
    const b = { ...run(2, { conclusion: "success" }), workflow_id: undefined, created_at: undefined };
    expect(await failed([a, b])).toEqual([]);
  });
});

describe("greenWorkflows (T-71)", () => {
  const green = async (runs: Run[]) => {
    const get: GhClient["get"] = async () => ({ workflow_runs: runs.map((r) => ({ ...r, html_url: "https://example.invalid/r", updated_at: "2026-12-04T06:00:00Z" })) });
    const client: GhClient = { get, live: async () => ({}), limit: async () => null, isLimitError: () => false };
    return createGithub(async () => "", () => undefined, client).greenWorkflows("o/r", ["beta"]);
  };
  it("lists a workflow only when its newest run succeeded", async () => {
    expect(await green([run(2, { conclusion: "success", created_at: "2026-12-04T05:00:00Z" }), run(1)])).toEqual([{ name: "Staging E2E", branch: "beta" }]);
    expect(await green([run(1, { conclusion: "success", created_at: "2026-12-04T03:00:00Z" }), run(2)])).toEqual([]);
  });
});
