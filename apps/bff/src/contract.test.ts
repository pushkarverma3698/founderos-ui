import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BriefSchema,
  DecisionActionResultSchema,
  DecisionListSchema,
  IdeaCreatedSchema,
  IdeaPreviewSchema,
  ProjectListSchema,
  ProjectSchema,
  RoutineStartSchema,
  RunListSchema,
} from "@founderos/contract";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import { createMockAdapter } from "./adapters/mock.js";
import type { Adapter } from "./adapters/types.js";
import { createApp } from "./app.js";

const post = (path: string, body?: unknown): [string, RequestInit] => [
  path,
  { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) },
];

const setups: [string, () => Adapter][] = [
  ["mock", () => createMockAdapter()],
  ["live on fixtures", () => createLiveAdapter({ exec: createFakeExec().exec, readText: async () => "", now: () => Date.parse("2026-12-01T00:00:00Z") })],
];

describe.each(setups)("one contract: %s", (_name, make) => {
  let apply: ReturnType<typeof vi.fn>;
  let app: ReturnType<typeof createApp>;
  const waiting = async () => DecisionListSchema.parse(await (await app.request("/api/decisions")).json()).decisions.filter((d) => d.status === "waiting");

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const adapter = make();
    apply = vi.fn(adapter.applyDecision);
    app = createApp({ ...adapter, applyDecision: apply });
  });
  afterEach(() => vi.useRealTimers());

  it("read routes parse against the contract", async () => {
    const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
    expect(BriefSchema.parse(await (await app.request(`/api/brief?since=${encodeURIComponent(since)}`)).json()).projects.length).toBeGreaterThan(0);
    const { projects } = ProjectListSchema.parse(await (await app.request("/api/projects")).json());
    const first = projects[0];
    if (!first) throw new Error("no projects");
    expect(ProjectSchema.parse(await (await app.request(`/api/projects/${first.id}`)).json()).id).toBe(first.id);
    expect((await app.request("/api/projects/nope")).status).toBe(404);
    expect(RunListSchema.parse(await (await app.request("/api/runs")).json()).runs.some((r) => r.prs.length > 0)).toBe(true);
    expect((await waiting()).length).toBeGreaterThan(1);
  });

  it("answer, default, later: held first, adapter sees it only after 10 s, undo cancels", async () => {
    const [a, b, c] = await waiting();
    if (!a || !b || !c) throw new Error("need three waiting decisions");
    const held = await app.request(...post(`/api/decisions/${a.id}/answer`, { text: "Hosted, 20 a month" }));
    expect(DecisionActionResultSchema.parse(await held.json())).toMatchObject({ id: a.id, action: "answer", state: "held" });
    expect((await app.request(...post(`/api/decisions/${a.id}/default`))).status).toBe(409);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(apply).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(apply).toHaveBeenCalledWith(a.id, { kind: "answer", text: "Hosted, 20 a month" });
    expect((await waiting()).some((d) => d.id === a.id)).toBe(false);

    await app.request(...post(`/api/decisions/${b.id}/default`));
    expect((await app.request(...post(`/api/decisions/${b.id}/undo`))).status).toBe(200);
    await app.request(...post(`/api/decisions/${c.id}/later`));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(apply).toHaveBeenCalledTimes(1);
    expect((await app.request(...post("/api/decisions/nope/default"))).status).toBe(404);
  });
});

describe("live adapter", () => {
  it("answer and default become tracker unblock argument arrays; ids round-trip to project and T-n", async () => {
    const fake = createFakeExec();
    const adapter = createLiveAdapter({ exec: fake.exec, readText: async () => "" });
    expect((await adapter.listDecisions()).map((d) => d.id)).toEqual(["harbor:T-2", "lantern:T-4", "lantern:T-7"]);
    await adapter.applyDecision("lantern:T-7", { kind: "answer", text: "--take-default; echo hi" });
    await adapter.applyDecision("lantern:T-4", { kind: "default" });
    expect(fake.writes).toEqual([
      ["tracker", "unblock", "T-7", "--project", "lantern", "--note=--take-default; echo hi"],
      ["tracker", "unblock", "T-4", "--project", "lantern", "--take-default"],
    ]);
    expect((await adapter.listDecisions()).filter((d) => d.status === "done").map((d) => d.id)).toEqual(["lantern:T-7", "lantern:T-4"]);
    await expect(adapter.applyDecision("harbor:T-2", { kind: "default" })).rejects.toThrow(/no default/);
    await expect(adapter.applyDecision("lantern:T-99", { kind: "default" })).rejects.toThrow(/no waiting/);
    expect(fake.writes).toHaveLength(2);
  });

  it("a read within 60 s of the last tracker read answers from it; a write or an older read asks the tracker again", async () => {
    const fake = createFakeExec();
    let t = Date.parse("2026-12-01T00:00:00Z");
    const adapter = createLiveAdapter({ exec: fake.exec, readText: async () => "", now: () => t });
    const needsCalls = () => fake.calls.filter((c) => c[0] === "tracker" && c[1] === "needs").length;
    await adapter.listDecisions();
    await adapter.listDecisions();
    expect(needsCalls()).toBe(1);
    t += 61_000;
    await adapter.listDecisions();
    expect(needsCalls()).toBe(2);
    await adapter.applyDecision("lantern:T-4", { kind: "default" });
    const n = needsCalls();
    await adapter.listDecisions();
    expect(needsCalls()).toBe(n + 1);
  });

  it("maps fixture rows: question, default, reversible, reason, CI, merged PRs in the run window", async () => {
    const fake = createFakeExec();
    const adapter = createLiveAdapter({ exec: fake.exec, readText: async () => '{"ts":"2026-11-30T13:00:00Z","repo":"lantern"}\nnot json\n' });
    const t4 = (await adapter.listDecisions()).find((d) => d.id === "lantern:T-4");
    expect(t4).toMatchObject({ default: "Hosted plan", reversible: true, reason: "money", status: "waiting", askedAt: "2026-11-29T08:15:00.000Z" });
    expect(t4?.question.startsWith("needs founder")).toBe(false);
    const projects = await adapter.listProjects();
    expect(projects.map((p) => [p.id, p.ciState, p.decisionsWaiting])).toEqual([["lantern", "green", 2], ["harbor", "red", 1]]);
    expect(projects[0]?.lastRunAt).toBe("2026-11-30T13:00:00.000Z");
    const runs = await adapter.listRuns();
    expect(runs.map((r) => [r.projectId, r.state, r.prs.map((p) => p.number)])).toEqual([["lantern", "ok", [12]], ["harbor", "failed", []]]);
    expect(fake.writes).toEqual([]);
  });

  it("without systemctl or the notify log (a Mac): runs are [], it logs once, no throw", async () => {
    const fake = createFakeExec();
    const logged: string[] = [];
    const adapter = createLiveAdapter({
      exec: (f, a) => (f === "systemctl" ? Promise.reject(new Error("spawn systemctl ENOENT")) : fake.exec(f, a)),
      readText: () => Promise.reject(new Error("no log")),
      logOnce: (key) => void logged.push(key),
    });
    expect(await adapter.listRuns()).toEqual([]);
    expect(await adapter.listRuns()).toEqual([]);
    expect((await adapter.listProjects()).length).toBe(2);
    expect(logged).toContain("systemctl");
  });

  it("many clients share one poll; a new blocked row reaches each; the poll stops with the last client", async () => {
    vi.useFakeTimers();
    try {
      const fake = createFakeExec();
      let hideT7 = true;
      const exec: typeof fake.exec = async (f, a) => {
        const out = await fake.exec(f, a);
        return hideT7 && f === "tracker" && a[0] === "needs" ? JSON.stringify((JSON.parse(out) as string[]).filter((l) => !l.startsWith("lantern T-7 "))) : out;
      };
      const adapter = createLiveAdapter({ exec, readText: async () => "", pollMs: 1_000 });
      const a: string[] = [];
      const b: string[] = [];
      const offA = adapter.subscribe((e) => void (e.type === "decision.new" && a.push(e.decision.id)));
      const offB = adapter.subscribe((e) => void (e.type === "decision.new" && b.push(e.decision.id)));
      await vi.advanceTimersByTimeAsync(0);
      const needsCalls = () => fake.calls.filter((c) => c[1] === "needs").length;
      expect(needsCalls()).toBe(1);
      hideT7 = false;
      await vi.advanceTimersByTimeAsync(1_000);
      expect(needsCalls()).toBe(2);
      expect([a, b]).toEqual([["lantern:T-7"], ["lantern:T-7"]]);
      offA();
      offB();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(needsCalls()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ideas: preview picks from tracker project names; filing is one tracker add argument array; the title and notes never become flags", async () => {
    const fake = createFakeExec();
    const app = createApp(createLiveAdapter({ exec: fake.exec, readText: async () => "" }));
    const preview = IdeaPreviewSchema.parse(await (await app.request(...post("/api/ideas/preview", { text: "Harbor invoices crash on export" }))).json());
    expect(preview).toMatchObject({ projectId: "harbor", type: "bug", projects: ["lantern", "harbor"] });
    const card = { title: "--project evil", why: "-x; echo hi", doneWhen: "Done" };
    const res = await app.request(...post("/api/ideas", { projectId: "lantern", type: "improvement", card }));
    expect(IdeaCreatedSchema.parse(await res.json())).toEqual({ cardId: "T-21", projectId: "lantern", url: "https://example.invalid/trackers/lantern.csv" });
    expect(fake.writes).toEqual([["tracker", "add", "--project", "lantern", "--type", "improvement", "--notes=Why: -x; echo hi\nDone when: Done", "--", "--project evil"]]);
    expect((await app.request(...post("/api/ideas", { projectId: "../etc", type: "bug", card }))).status).toBe(400);
    expect((await app.request(...post("/api/ideas", { projectId: "nope", type: "bug", card }))).status).toBe(400);
    expect(fake.writes).toHaveLength(1);
  });

  it("build now: sudo -n systemctl start only for a known, well-formed project; running means no start", async () => {
    const fake = createFakeExec();
    const app = createApp(createLiveAdapter({ exec: fake.exec, readText: async () => "" }));
    const start = async (p: string) => app.request(...post(`/api/routines/${encodeURIComponent(p)}/start`));
    expect(RoutineStartSchema.parse(await (await start("lantern")).json()).state).toBe("started");
    expect(fake.writes).toEqual([["sudo", "-n", "systemctl", "start", "claude-routine@lantern.service"]]);
    expect(RoutineStartSchema.parse(await (await start("lantern")).json()).state).toBe("already-running");
    for (const bad of ["nope", "Lantern", "-lantern", "a b", "lantern.service", "../x"]) expect((await start(bad)).status).toBe(400);
    expect(fake.writes).toHaveLength(1);
  });

  it("build now: an activating unit is already running, and a failing systemctl show starts nothing", async () => {
    const fake = createFakeExec();
    const activating = createApp(createLiveAdapter({ exec: async (f, a) => (f === "systemctl" && a[0] === "show" ? "ActiveState=activating\n" : fake.exec(f, a)), readText: async () => "" }));
    expect(RoutineStartSchema.parse(await (await activating.request(...post("/api/routines/harbor/start"))).json()).state).toBe("already-running");
    const blind = createApp(createLiveAdapter({ exec: async (f, a) => (f === "systemctl" ? Promise.reject(new Error("no systemd")) : fake.exec(f, a)), readText: async () => "" }));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await blind.request(...post("/api/routines/harbor/start"))).status).toBe(500);
    quiet.mockRestore();
    expect(fake.writes).toEqual([]);
  });
});
