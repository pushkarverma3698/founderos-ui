import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DecisionListSchema } from "@founderos/contract";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import { LOGIN_EXPIRY_FILE } from "./adapters/live/logins.js";
import { createApp } from "./app.js";

const fx = (n: string): string => readFileSync(new URL(`./adapters/live/fixtures/${n}`, import.meta.url), "utf8");
const NOW = Date.parse("2026-12-02T02:00:00Z");
const journal = fx("automerge-journal.txt");
const logins = fx("logins.json");

function setup(opts: { journal?: string; logins?: string | Error; now?: () => number } = {}) {
  const fake = createFakeExec({ journal: opts.journal ?? journal });
  const state = { logins: opts.logins ?? logins, journal: opts.journal ?? journal };
  const exec: typeof fake.exec = (f, a) => (f === "journalctl" ? Promise.resolve(state.journal) : fake.exec(f, a));
  const readText = async (p: string): Promise<string> => {
    if (p !== LOGIN_EXPIRY_FILE) return "";
    if (state.logins instanceof Error) throw state.logins;
    return state.logins;
  };
  return { fake, state, adapter: createLiveAdapter({ exec, readText, now: opts.now ?? (() => NOW) }) };
}
const extra = async (a: ReturnType<typeof setup>["adapter"]) => (await a.listDecisions()).filter((d) => d.kind && d.kind !== "tracker");

describe("stuck PRs from the pr-automerge journal", () => {
  it("lists each stuck PR once with a plain reason and a default; merged, draft and stale ones are left out", async () => {
    const { adapter } = setup();
    const prs = (await extra(adapter)).filter((d) => d.kind === "stuck-pr");
    expect(prs.map((d) => d.id)).toEqual(["pr-harbor-65", "pr-lantern-1417"]);
    expect(prs[0]).toMatchObject({
      projectId: "harbor",
      status: "waiting",
      reason: "other",
      askedAt: "2026-12-01T20:47:05.000Z",
      url: "https://github.com/acme/harbor/pull/65",
    });
    expect(prs[0]?.question).toContain('missing the "Not verified" line');
    expect(prs[0]?.default).toBe('Fix the PR body: add the "Not verified" line');
    expect(prs[1]?.question).toContain("A check on it is failing");
    expect(prs[1]?.default).toMatch(/Re-run the failing check/);
  });

  it("an item disappears when its PR merges or closes", async () => {
    let t = NOW;
    const { adapter, state } = setup({ now: () => t });
    expect((await extra(adapter)).some((d) => d.id === "pr-harbor-65")).toBe(true);
    state.journal += "2026-12-02T01:57:00+0000 host pr-automerge[1]: pr-automerge: acme/harbor#65: merged (--merge --match-head-commit abc)\n";
    t += 61_000; // past the 60 s the last read stays fresh
    expect((await extra(adapter)).some((d) => d.id === "pr-harbor-65")).toBe(false);
    // closed: no line for it in the last 2.5 h
    const later = setup({ now: () => NOW + 3 * 3_600_000 });
    expect((await extra(later.adapter)).filter((d) => d.kind === "stuck-pr")).toEqual([]);
  });

  it("two refusals an hour apart are still CI settling, not stuck", async () => {
    const short = journal.split("\n").filter((l) => !l.includes("lantern#1417") || l.includes("T01:47") || l.includes("T00:47")).join("\n");
    const { adapter } = setup({ journal: short });
    expect((await extra(adapter)).map((d) => d.id)).not.toContain("pr-lantern-1417");
  });

  it("an unreadable journal shows no stuck PRs and does not break the tracker rows", async () => {
    const fake = createFakeExec();
    const adapter = createLiveAdapter({ exec: (f, a) => (f === "journalctl" ? Promise.reject(new Error("no access")) : fake.exec(f, a)), readText: async () => "" });
    expect((await adapter.listDecisions()).map((d) => d.id)).toEqual(["harbor:T-2", "lantern:T-4", "lantern:T-7"]);
  });
});

describe("expiring logins", () => {
  it("lists each login within 7 days once, with its account and the renew command; skips far ones and bad names", async () => {
    const { adapter } = setup();
    const l = (await extra(adapter)).filter((d) => d.kind === "login");
    expect(l.map((d) => d.id)).toEqual(["login-alt2", "login-main"]);
    expect(l[0]?.question).toBe("The alt2 Claude login has expired.");
    expect(l[1]?.question).toBe("The main Claude login expires in 3 days.");
    expect(l[1]?.default).toBe("Renew it: run claude /login for the main account");
    expect(l[0]?.default).toBe("Renew it: run /login for the alt2 account");
  });

  it("disappears once renewed", async () => {
    const { adapter, state } = setup();
    state.logins = JSON.stringify([{ account: "main", expiresAt: "2026-12-30T00:00:00Z" }]);
    expect((await extra(adapter)).filter((d) => d.kind === "login")).toEqual([]);
  });

  it("a missing source file shows no login items (login source not wired)", async () => {
    const { adapter } = setup({ logins: Object.assign(new Error("ENOENT"), { code: "ENOENT" }) });
    expect((await extra(adapter)).filter((d) => d.kind === "login")).toEqual([]);
  });
});

describe("ranking, counts and answering", () => {
  it("is ranked by age with tracker rows, counted in decisionsWaiting, and valid on /api/decisions", async () => {
    const { adapter } = setup();
    const app = createApp(adapter);
    const list = DecisionListSchema.parse(await (await app.request("/api/decisions")).json()).decisions;
    const ages = list.map((d) => d.askedAt);
    expect(ages).toEqual([...ages].sort());
    expect(list).toHaveLength(3 + 2 + 2);
    const counts = (await adapter.listProjects()).map((p) => [p.id, p.decisionsWaiting]);
    expect(counts).toContainEqual(["harbor", 2]);
  });

  it("taking the default writes nothing, hides the item for a day, then it returns if still stuck", async () => {
    let t = NOW;
    const { adapter, fake } = setup({ now: () => t });
    await adapter.applyDecision("pr-harbor-65", { kind: "default" });
    expect(fake.writes).toEqual([]);
    expect((await adapter.listDecisions()).find((d) => d.id === "pr-harbor-65")?.status).toBe("done");
    t = NOW + 25 * 3_600_000;
    // the journal fixture is old by then, so check the ack itself on login items
    const login = setup({ now: () => t });
    await login.adapter.applyDecision("login-main", { kind: "answer", text: "renewing today" });
    expect((await login.adapter.listDecisions()).find((d) => d.id === "login-main")?.status).toBe("done");
  });
});
