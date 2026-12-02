import { describe, expect, it } from "vitest";
import { BriefSchema, SeenSchema, type Brief, type Decision, type Run } from "@founderos/contract";
import { createMockAdapter } from "./adapters/mock.js";
import { createApp } from "./app.js";
import { collectLines, describeProject, runResultText, spokenText, withText } from "./brief.js";
import { createSeenStore } from "./seen.js";

const T = "2026-12-01T10:00:00.000Z";
const run = (over: Partial<Run>): Run => ({ id: "r", projectId: "p", routine: "nightly-build", startedAt: T, state: "ok", prs: [], ci: "green", ...over });
const decision = (over: Partial<Decision>): Decision => ({
  id: "d", projectId: "p", taskId: "T-1", title: "Ship it?", question: "?", default: "yes", reason: "other", reversible: true, askedAt: T, status: "waiting", ...over,
});

describe("runResultText", () => {
  it("says built n, failed, no tasks, running", () => {
    expect(runResultText(run({ prs: [{ number: 1, title: "a", url: "u" }, { number: 2, title: "b", url: "u" }] }))).toBe("nightly-build built 2");
    expect(runResultText(run({ state: "failed" }))).toBe("nightly-build failed");
    expect(runResultText(run({ state: "skipped" }))).toBe("nightly-build: no tasks");
    expect(runResultText(run({ state: "running" }))).toBe("nightly-build is running");
  });
});

describe("collectLines", () => {
  it("links merged PRs and decisions, skips older rows", () => {
    const from = Date.parse(T) - 1000;
    const lines = collectLines(
      "p",
      [run({ prs: [{ number: 7, title: "Fix it", url: "https://example.invalid/pr/7" }] }), run({ id: "old", startedAt: "2026-11-01T00:00:00.000Z" }), run({ id: "other", projectId: "q" })],
      [decision({}), decision({ id: "d2", projectId: "q" })],
      from,
    );
    expect(lines.map((l) => [l.kind, l.href])).toEqual(expect.arrayContaining([["merged", "https://example.invalid/pr/7"], ["decision", "/decide"], ["run", undefined]]));
    expect(lines).toHaveLength(3);
  });
});

describe("describeProject", () => {
  const base = { projectId: "p", name: "Lantern", ciState: "green" as const };
  it("builds the headline from counts and the detail from titles", () => {
    const d = describeProject({
      ...base,
      lines: [
        { kind: "merged", text: "Merged #1: Add list", at: T },
        { kind: "merged", text: "Merged #2: Fix flicker", at: T },
        { kind: "ci-red", text: "CI is red", at: T },
        { kind: "run", text: "nightly-build built 2", at: T },
        { kind: "decision", text: "Needs you: Ship it?", at: T },
      ],
    });
    expect(d.headline).toBe("Lantern: 2 merged, CI red, 1 decision for you");
    expect(d.detail).toBe("Add list. Fix flicker. nightly-build built 2. Ship it?");
  });
  it("falls back to a run count", () => {
    expect(describeProject({ ...base, lines: [{ kind: "run", text: "nightly-build: no tasks", at: T }] }).headline).toBe("Lantern: 1 run");
  });
  it("spokenText joins projects and is empty for none", () => {
    const brief: Brief = { since: T, generatedAt: T, projects: [{ ...base, lines: [{ kind: "ci-red", text: "CI is red", at: T }] }] };
    expect(spokenText(withText(brief))).toBe("Lantern: CI red.");
    expect(spokenText({ ...brief, projects: [] })).toBe("");
  });
});

describe("seen store and routes", () => {
  it("remembers per user and keeps the since moving only forward", async () => {
    const store = createSeenStore();
    const app = createApp(createMockAdapter(), undefined, { seen: store });
    const post = (user: string, body?: unknown) =>
      app.request("/api/brief/seen", { method: "POST", headers: { "content-type": "application/json", "Tailscale-User-Login": user }, body: JSON.stringify(body ?? {}) });
    const before = Date.now();
    const a = SeenSchema.parse(await (await post("a@example.com")).json());
    expect(Date.parse(a.since)).toBeGreaterThanOrEqual(before);
    // since defaults to the stored time for that user only
    const briefA = BriefSchema.parse(await (await app.request("/api/brief", { headers: { "Tailscale-User-Login": "a@example.com" } })).json());
    expect(briefA.since).toBe(a.since);
    const briefB = BriefSchema.parse(await (await app.request("/api/brief", { headers: { "Tailscale-User-Login": "b@example.com" } })).json());
    expect(Date.parse(briefB.since)).toBeLessThan(before - 3_600_000);
    // an earlier `at` never moves it back; a future one is clamped to now
    expect(SeenSchema.parse(await (await post("a@example.com", { at: "2020-01-01T00:00:00.000Z" })).json()).since).toBe(a.since);
    const future = SeenSchema.parse(await (await post("c@example.com", { at: "2999-01-01T00:00:00.000Z" })).json());
    expect(Date.parse(future.since)).toBeLessThan(Date.now() + 1000);
    expect((await post("a@example.com", { at: "nope" })).status).toBe(400);
  });
  it("brief carries headline and detail per project, and a result line per run", async () => {
    const app = createApp(createMockAdapter());
    const week = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const brief = BriefSchema.parse(await (await app.request(`/api/brief?since=${encodeURIComponent(week)}`)).json());
    expect(brief.projects.every((p) => p.headline && p.detail !== undefined)).toBe(true);
    const all = brief.projects.flatMap((p) => p.lines.map((l) => l.text));
    expect(all.some((t) => /built \d+$/.test(t))).toBe(true);
    expect(all.some((t) => /no tasks$/.test(t))).toBe(true);
    expect(all.some((t) => /failed$/.test(t))).toBe(true);
  });
});
