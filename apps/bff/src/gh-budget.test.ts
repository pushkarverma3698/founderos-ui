import { describe, expect, it, vi } from "vitest";
import type { Event } from "@founderos/contract";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import type { Exec } from "./adapters/live/exec.js";

const REPOS = ["a", "b", "c", "d", "e", "f", "g", "h"].map((n) => `example-org/repo-${n}`);
const MIN = 60_000;

/** What GitHub would answer for a path. repo-c gets a new merged PR every 20 minutes, so some answers do change. */
function bodyOf(path: string): string {
  if (path.includes("/compare/main...beta")) return '{"ahead_by":3}';
  if (path.includes("/pulls?base=main")) return '[{"number":9,"html_url":"https://example.invalid/pull/9","head":{"ref":"chore/promote-x","sha":"abc"}}]';
  if (path.includes("/workflows/deploy.yml/runs")) return '{"workflow_runs":[{"head_sha":"abc","updated_at":"2026-12-01T20:52:00Z"}]}';
  if (path.includes("/check-runs")) return '{"check_runs":[{"status":"completed","conclusion":"success"}]}';
  if (path.includes("/actions/runs")) return '{"workflow_runs":[]}';
  if (path.includes("repo-c/pulls?state=closed")) return JSON.stringify([{ number: Math.floor(Date.now() / (20 * MIN)), title: "x", html_url: "https://example.invalid/pull/1", merged_at: new Date().toISOString() }]);
  return "[]";
}

/** A gh that answers like GitHub: an ETag on every 200, and a 304 (no quota) when If-None-Match still matches. */
function etagGh() {
  const base = createFakeExec();
  let counted = 0;
  let free = 0;
  const exec: Exec = async (file, args) => {
    if (file === "tracker" && args.join(" ") === "projects --json") {
      return JSON.stringify(REPOS.map((r) => ({ project: r.split("/")[1], code_repo: r, base: "beta", tracker: "x/y.csv", paused: false })));
    }
    if (file !== "gh") return base.exec(file, args);
    if (args[1] === "rate_limit") return JSON.stringify({ resources: { core: { remaining: 4000, reset: 0 } } });
    const body = bodyOf(args[1] ?? "");
    const etag = `"${Buffer.from(body).toString("base64").slice(-16)}"`;
    const ifNone = args[args.indexOf("-H") + 1];
    if (args.includes("-H") && ifNone === `If-None-Match: ${etag}`) {
      free++;
      throw Object.assign(new Error("gh: HTTP 304"), { stdout: `HTTP/2.0 304 Not Modified\r\nEtag: ${etag}\r\n\r\n`, stderr: "gh: HTTP 304" });
    }
    counted++;
    return `HTTP/2.0 200 OK\r\nEtag: ${etag}\r\n\r\n${body}`;
  };
  return { exec, spent: () => ({ counted, free }) };
}

describe("GitHub call budget at normal use", () => {
  it("stays under 150 counted calls an hour for 8 repos with an open client reading every 30 s", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.parse("2026-12-03T12:00:00Z"));
      const { exec, spent } = etagGh();
      const adapter = createLiveAdapter({ exec });
      const events: Event[] = [];
      const stop = adapter.subscribe((e) => events.push(e));
      for (let t = 0; t < 60 * MIN; t += 30_000) {
        await Promise.all([adapter.getBrief(new Date(Date.now() - 60 * MIN)), adapter.listWaitingPrs!(), adapter.githubLimit!()]);
        await vi.advanceTimersByTimeAsync(30_000);
      }
      stop();
      const { counted, free } = spent();
      expect(counted).toBeLessThanOrEqual(150);
      expect(free).toBeGreaterThan(0); // the saving comes from 304s, not from asking less often than the screens need
    } finally {
      vi.useRealTimers();
    }
  });
});
