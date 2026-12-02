import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NeedListSchema, spokenNeeds, type Need } from "@founderos/contract";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import { LOGIN_EXPIRY_FILE } from "./adapters/live/logins.js";
import { createMockAdapter } from "./adapters/mock.js";
import { createApp } from "./app.js";

const fx = (n: string): string => readFileSync(new URL(`./adapters/live/fixtures/${n}`, import.meta.url), "utf8");
const NOW = Date.parse("2026-12-02T02:00:00Z");

function setup(opts: { pulls?: "fail" } = {}) {
  const fake = createFakeExec({ journal: fx("automerge-journal.txt") });
  const exec: typeof fake.exec = (f, a) => (opts.pulls === "fail" && f === "gh" && a[1]?.includes("state=open") ? Promise.reject(new Error("rate limited")) : fake.exec(f, a));
  const readText = async (p: string): Promise<string> => (p === LOGIN_EXPIRY_FILE ? fx("logins.json") : "");
  const adapter = createLiveAdapter({ exec, readText, now: () => NOW, logOnce: () => undefined });
  return { fake, app: createApp(adapter) };
}
const get = async (app: ReturnType<typeof setup>["app"]) => NeedListSchema.parse(await (await app.request("/api/needs")).json());
const of = (needs: Need[], source: Need["source"]) => needs.filter((n) => n.source === source);

describe("GET /api/needs on the live adapter", () => {
  it("tracker needs: one row each, with the blocker as why and the tracker default", async () => {
    const { needs } = await get(setup().app);
    const t = of(needs, "tracker");
    expect(t.map((n) => n.id).sort()).toEqual(["harbor:T-2", "lantern:T-4", "lantern:T-7"]);
    const row = t.find((n) => n.id === "lantern:T-4");
    expect(row).toMatchObject({ project: "lantern", what: "Pick a hosting plan", default: "Hosted plan", action: { decisionId: "lantern:T-4" } });
    expect(row?.why).toContain("hosting plan");
    expect(of(needs, "tracker").find((n) => n.id === "lantern:T-7")?.default).toMatch(/nothing|stays/i);
  });

  it("PRs: open non-draft PRs without auto-merge, one gh call per repo, and a stuck PR is listed once", async () => {
    const { app, fake } = setup();
    const { needs } = await get(app);
    const prs = of(needs, "pr");
    expect(prs.map((n) => n.id).sort()).toEqual(["pr-harbor-65", "pr-lantern-1417", "pr-lantern-21"]);
    const open = prs.find((n) => n.id === "pr-lantern-21");
    expect(open).toMatchObject({ project: "lantern", what: "PR #21: Add the invented export", action: { label: "Open PR", url: "https://example.invalid/example-org/lantern/pull/21" } });
    expect(open?.default).toMatch(/stays open/i);
    expect(prs.find((n) => n.id === "pr-lantern-1417")?.why).toContain("will not merge");
    const opens = fake.calls.filter((c) => c[0] === "gh" && c[2]?.includes("state=open"));
    expect(opens.map((c) => c[2]?.split("/pulls")[0]).sort()).toEqual(["repos/example-org/harbor", "repos/example-org/lantern"]);
  });

  it("logins: expired and expiring within a week, with the renew command as the default", async () => {
    const { needs } = await get(setup().app);
    const l = of(needs, "login");
    expect(l.map((n) => n.id).sort()).toEqual(["login-alt2", "login-main"]);
    expect(l.find((n) => n.id === "login-main")?.default).toContain("claude /login");
  });

  it("approvals: a placeholder row naming T-19, last, shown but not counted", async () => {
    const list = await get(setup().app);
    const last = list.needs.at(-1);
    expect(last).toMatchObject({ source: "approvals", placeholder: true });
    expect(last?.what).toBe("Approvals not connected yet (T-19)");
    expect(list.count).toBe(list.needs.length - 1);
  });

  it("an unreadable repo drops its PR rows only; every other source still shows", async () => {
    const { needs } = await get(setup({ pulls: "fail" }).app);
    expect(of(needs, "pr").map((n) => n.id)).toEqual(["pr-harbor-65", "pr-lantern-1417"]);
    expect(of(needs, "tracker")).toHaveLength(3);
  });

  it("every row has all five fields filled", async () => {
    for (const n of (await get(setup().app)).needs) {
      for (const k of ["source", "what", "why", "default", "askedAt"] as const) expect(n[k], `${n.id} ${k}`).toBeTruthy();
      expect(n.action.label).toBeTruthy();
    }
  });
});

describe("the waiting command reads the same list", () => {
  it("speaks the count and the top 3, and the chip count equals the list count", async () => {
    const { app } = setup();
    const res = await app.request("/api/commands", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "waiting" }) });
    const body = (await res.json()) as { data: { text: string; count: number; needs: Need[] } };
    const list = await get(app);
    expect(body.data.count).toBe(list.count);
    expect(body.data.text).toMatch(new RegExp(`^${list.count} waiting for you. Top 3: `));
    expect(body.data.text.split(";")).toHaveLength(3);
    expect(body.data.needs.map((n) => n.id)).toEqual(list.needs.map((n) => n.id));
  });

  it("the mock adapter still lists a placeholder, so the row is never silently missing", async () => {
    const list = await get(createApp(createMockAdapter()));
    expect(list.needs.at(-1)?.placeholder).toBe(true);
    expect(list.count).toBeGreaterThan(10);
  });
});

describe("spokenNeeds", () => {
  it("says nothing is waiting when only the placeholder is left", () => {
    expect(spokenNeeds([{ id: "a", source: "approvals", project: "x", what: "w", why: "y", default: "d", action: { label: "l" }, askedAt: "2026-12-02T00:00:00Z", placeholder: true }])).toBe("Nothing is waiting.");
  });
});
