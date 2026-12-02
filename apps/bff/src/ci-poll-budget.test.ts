import { describe, expect, it, vi } from "vitest";
import type { Event } from "@founderos/contract";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import type { Exec } from "./adapters/live/exec.js";

const REPOS = ["a", "b", "c", "d", "e"].map((n) => `example-org/repo-${n}`);
const MIN = 60_000;

/** Five repos on a fake clock; every gh call is logged. A red run lands on repo-c's base 10 minutes in. */
function setup() {
  const base = createFakeExec();
  const ghCalls: string[][] = [];
  let redAt = 0;
  const exec: Exec = async (file, args) => {
    if (file === "tracker" && args.join(" ") === "projects --json") {
      return JSON.stringify(REPOS.map((r) => ({ project: r.split("/")[1], code_repo: r, base: "beta", tracker: "x/y.csv", paused: false })));
    }
    if (file === "gh") {
      ghCalls.push([file, ...args]);
      if (args[1]?.includes("repo-c/actions/runs") && redAt && Date.now() >= redAt) {
        const at = new Date(redAt).toISOString();
        return JSON.stringify({ workflow_runs: [{ id: 777, name: "CI", head_branch: "beta", status: "completed", conclusion: "failure", html_url: "https://github.com/example-org/repo-c/actions/runs/777", updated_at: at }] });
      }
      if (args[1]?.includes("/actions/runs")) return '{"workflow_runs":[]}';
      return "[]";
    }
    return base.exec(file, args);
  };
  return { exec, ghCalls, setRed: (t: number) => (redAt = t) };
}

describe("CI poll call budget", () => {
  it("makes at most 300 gh calls in an hour for 5 repos, and ci.red still fires within one interval", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.parse("2026-12-01T12:00:00Z"));
      const { exec, ghCalls, setRed } = setup();
      const adapter = createLiveAdapter({ exec });
      const events: Event[] = [];
      const stop = adapter.subscribe((e) => events.push(e));
      setRed(Date.now() + 10 * MIN);
      await vi.advanceTimersByTimeAsync(10 * MIN + 2 * MIN);
      const red = events.filter((e) => e.type === "ci.red");
      expect(red).toHaveLength(1);
      expect(red[0]).toMatchObject({ runId: 777 });
      await vi.advanceTimersByTimeAsync(50 * MIN);
      const runCalls = ghCalls.filter((c) => c[2]?.includes("/actions/runs"));
      expect(runCalls.length).toBeLessThanOrEqual(300);
      expect(ghCalls.length).toBeLessThanOrEqual(300);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
