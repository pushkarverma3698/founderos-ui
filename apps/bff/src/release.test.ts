import { describe, expect, it } from "vitest";
import { CommandResultSchema } from "@founderos/contract";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import { createMockAdapter } from "./adapters/mock.js";
import type { Adapter } from "./adapters/types.js";
import { createApp } from "./app.js";
import { createDecisionService } from "./decisions.js";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const post = (app: ReturnType<typeof createApp>, body: unknown) =>
  app.request("/api/commands", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const appFor = (a: Adapter) => createApp(a, createDecisionService(a, { holdMs: 60_000 }));

describe("live release line (fake exec)", () => {
  it("reads the three GETs and the timer: lantern has a green promotion PR, harbor (base main) none", async () => {
    const fake = createFakeExec();
    const adapter = createLiveAdapter({ exec: fake.exec, now: () => NOW });
    const projects = await adapter.listProjects();
    expect(projects.find((p) => p.id === "lantern")?.release).toEqual({
      aheadBy: 4,
      promotionPr: { number: 44, url: "https://example.invalid/example-org/lantern/pull/44", ci: "green" },
      nextAutomergeAt: "2026-12-02T15:47:00.000Z",
      prod: { sha: "100efb92c0de0000000000000000000000000000", at: "2026-12-01T20:52:00Z" },
    });
    expect(projects.find((p) => p.id === "harbor")?.release).toBeUndefined();
    expect(fake.calls.filter((c) => c[0] === "gh" && c[2]?.includes("harbor") && /compare|deploy/.test(c[2] ?? ""))).toEqual([]);
  });

  it("shows the sha from the deploy timer's file and makes no deploy.yml call (fake fs)", async () => {
    const fake = createFakeExec();
    const sha = "b".repeat(40);
    const read = async (path: string) => {
      if (path !== "/fake/.deployed") throw new Error(`unexpected read ${path}`);
      return { text: `${sha}\n`, mtimeMs: Date.parse("2026-12-02T09:30:00Z") };
    };
    const adapter = createLiveAdapter({ exec: fake.exec, now: () => NOW, readDeployed: read, deployedFiles: { "example-org/lantern": "/fake/.deployed" } });
    const projects = await adapter.listProjects();
    expect(projects.find((p) => p.id === "lantern")?.release?.prod).toEqual({ sha, at: "2026-12-02T09:30:00.000Z" });
    expect(fake.calls.filter((c) => c[0] === "gh" && c[2]?.includes("deploy.yml"))).toEqual([]);
  });

  it("falls back to deploy.yml when the file is unreadable", async () => {
    const adapter = createLiveAdapter({ exec: createFakeExec().exec, now: () => NOW, readDeployed: async () => { throw new Error("ENOENT"); }, deployedFiles: { "example-org/lantern": "/fake/.deployed" }, logOnce: () => undefined });
    expect((await adapter.listProjects()).find((p) => p.id === "lantern")?.release?.prod?.sha).toBe("100efb92c0de0000000000000000000000000000");
  });

  it("answers 'is it promoted?' as text, by voice too, and Merge now stays a tier 3 card", async () => {
    const adapter = createLiveAdapter({ exec: createFakeExec().exec, now: () => NOW });
    const app = appFor(adapter);
    for (const channel of ["voice", "car", "text"]) {
      const res = CommandResultSchema.parse(await (await post(app, { text: "is it promoted?", channel })).json());
      expect(res.status).toBe("ok");
      const data = (res.status === "ok" ? res.data : {}) as { text: string };
      expect(data.text).toBe("lantern: beta 4 ahead · promotion #44 CI green · merges itself at 15:47 · prod 100efb92 since 1 Dec 20:52");
    }
    const merge = CommandResultSchema.parse(await (await post(app, { id: "merge-pr", args: { projectId: "lantern", pr: 44 }, channel: "button" })).json());
    expect(merge.status).toBe("needs_tap");
    expect((await post(app, { id: "merge-pr", args: { projectId: "lantern", pr: 44 }, channel: "voice" })).status).toBe(403);
  });
});

describe("mock release", () => {
  it("says no promotion PR for a project that is ahead without one", async () => {
    const res = CommandResultSchema.parse(await (await post(appFor(createMockAdapter()), { id: "release" })).json());
    const text = String((res.status === "ok" ? (res.data as { text: string }).text : ""));
    expect(text).toContain("Harbor Billing: beta 2 ahead, no promotion PR");
  });
});
