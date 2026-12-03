import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { createMockAdapter } from "./adapters/mock.js";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import type { Exec } from "./adapters/live/exec.js";
import { buildPrompt } from "./ask/flags.js";
import type { AskFn } from "./ask/types.js";
import { limitLine } from "./ask/limit.js";

const MIN = 60_000;
const ask = async (app: ReturnType<typeof createApp>, text: string) =>
  (await (await app.request("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) })).json()) as { text: string };

const limitedErr = () =>
  Object.assign(new Error("gh: API rate limit exceeded for user ID 1. (HTTP 403)"), {
    stdout: `HTTP/2.0 403 Forbidden\r\nX-Ratelimit-Remaining: 0\r\nX-Ratelimit-Reset: ${Math.floor(Date.now() / 1000) + 900}\r\n\r\n{"message":"API rate limit exceeded"}`,
    stderr: "gh: API rate limit exceeded for user ID 1. (HTTP 403)",
  });

describe("GitHub limit in the assistant's answer", () => {
  it("says plainly that the limit is reached and how old the data is, and tells Claude not to run gh", async () => {
    const now = Date.now();
    const adapter = { ...createMockAdapter(), githubLimit: async () => ({ since: new Date(now - 2 * MIN).toISOString(), resetAt: new Date(now + 20 * MIN).toISOString(), dataFrom: new Date(now - 12 * MIN).toISOString() }) };
    const seen: Parameters<AskFn>[0][] = [];
    const app = createApp(adapter, undefined, { ask: async (input) => (seen.push(input), { say: "Two PRs are open on founderos-ui." }) });
    const reply = await ask(app, "what's open on founderos-ui");
    expect(reply.text).toBe("GitHub limit reached, data from 12 minutes ago. Two PRs are open on founderos-ui.");
    expect(seen[0]?.githubNote).toMatch(/GitHub API limit is reached/);
    expect(buildPrompt("hi", [], undefined, seen[0]?.githubNote)).toContain("Do not run gh");
  });

  it("says nothing extra when GitHub is fine", async () => {
    const adapter = { ...createMockAdapter(), githubLimit: async () => null };
    const app = createApp(adapter, undefined, { ask: async () => ({ say: "All quiet." }) });
    expect((await ask(app, "how are things")).text).toBe("All quiet.");
  });

  it("words the line by age, and without data names the reset", () => {
    const now = Date.parse("2026-12-03T10:00:00Z");
    const at = (ms: number) => new Date(now + ms).toISOString();
    expect(limitLine({ since: at(0), resetAt: null, dataFrom: at(-20_000) }, now)).toBe("GitHub limit reached, data from under a minute ago.");
    expect(limitLine({ since: at(0), resetAt: null, dataFrom: at(-1 * MIN) }, now)).toBe("GitHub limit reached, data from 1 minute ago.");
    expect(limitLine({ since: at(0), resetAt: null, dataFrom: at(-150 * MIN) }, now)).toBe("GitHub limit reached, data from 3 hours ago.");
    expect(limitLine({ since: at(0), resetAt: at(25 * MIN), dataFrom: null }, now)).toBe("GitHub limit reached, no GitHub data until it resets in 25 minutes.");
  });
});

describe("merge path under a rate limit", () => {
  function limitedLive() {
    const base = createFakeExec();
    const exec: Exec = vi.fn<Exec>(async (file, args) => {
      if (file === "gh") throw limitedErr();
      return base.exec(file, args);
    });
    return createLiveAdapter({ exec });
  }
  it("prHead says the limit, not 'I can't find PR'", async () => {
    await expect(limitedLive().prHead!("lantern", 44)).rejects.toThrow(/GitHub limit reached/);
  });
  it("mergePr says the limit, not 'CI is not green yet', and merges nothing", async () => {
    await expect(limitedLive().mergePr!("lantern", 44, "c0ffee0000000000000000000000000000000044")).rejects.toThrow(/GitHub limit reached/);
  });
  it("a merge that landed is reported merged even if the read after it hits the limit", async () => {
    const base = createFakeExec();
    let merged = false;
    const exec: Exec = async (file, args) => {
      if (file === "gh" && args[0] === "pr") return ((merged = true), "");
      if (file === "gh" && merged) throw limitedErr();
      return base.exec(file, args);
    };
    const sha = "c0ffee0000000000000000000000000000000044";
    expect(await createLiveAdapter({ exec }).mergePr!("lantern", 44, sha)).toEqual({ merged: true, sha });
  });
  it("mergePr reads CI live even when a cached green exists", async () => {
    const base = createFakeExec();
    const calls: string[][] = [];
    const exec: Exec = async (file, args) => {
      if (file === "gh") calls.push(args.slice());
      if (file === "gh" && args[0] === "pr") return "";
      return base.exec(file, args);
    };
    const adapter = createLiveAdapter({ exec });
    await adapter.listProjects(); // fills the cache with base-branch check-runs
    calls.length = 0;
    await adapter.mergePr!("lantern", 44, "c0ffee0000000000000000000000000000000044");
    const ci = calls.find((a) => a[1]?.includes("/commits/c0ffee0000000000000000000000000000000044/check-runs"));
    expect(ci).toBeDefined();
    expect(ci).not.toContain("-H"); // no If-None-Match: a live read
  });
});
