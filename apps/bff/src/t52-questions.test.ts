import { describe, expect, it } from "vitest";
import { DecisionListSchema, type Event } from "@founderos/contract";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import { createApp } from "./app.js";
import { createDecisionService } from "./decisions.js";
import { createPushRouter } from "./push/router.js";

const NOW = Date.parse("2026-12-03T02:00:00Z");
const row = (task: string, o: Record<string, string>) => ({ task, title: `Title ${task}`, status: "Blocked", asked: "2026-12-01T08:00Z", reversible: "yes", default: "", notes: "", ...o });

const NEEDS = [
  "orbit T-1 | 2d | Has a question | needs founder: May the agent rename the export? | default: Yes, rename it",
  "orbit T-2 | 2d | Placeholder blocker | needs founder: waits on a decision ('Needs his'); answer with tracker unblock T-2 --note '<what done looks like>' | no default",
  "quartz T-3 | 1d | No default | needs founder: Which region should it use? | no default",
  "quartz T-4 | 1d | Stakeholder row | needs stakeholder: The authority has not published the figures yet. | default: re-check",
  "quartz T-5 | 1d | Nothing anywhere | needs founder: waits on a decision | no default",
];
const LISTS: Record<string, unknown[]> = {
  orbit: [
    row("T-1", { blocker: "needs founder: May the agent rename the export?", default: "Yes, rename it" }),
    row("T-2", { blocker: "needs founder: waits on a decision ('Needs his'); answer with tracker unblock T-2 --note '<x>'", notes: "Why: x\nDecisions: Which voice may it use? Default: The cheapest one.\nEvidence: y" }),
  ],
  quartz: [
    row("T-3", { blocker: "needs founder: Which region should it use?" }),
    row("T-4", { blocker: "needs stakeholder: The authority has not published the figures yet.", default: "re-check" }),
    row("T-5", { blocker: "needs founder: waits on a decision", notes: "Decisions: none" }),
  ],
};

function setup(pollMs?: number) {
  const fake = createFakeExec();
  const writes: string[][] = [];
  const exec: typeof fake.exec = async (f, a) => {
    if (f === "tracker" && a[0] === "needs") return JSON.stringify(NEEDS);
    if (f === "tracker" && a[0] === "list" && LISTS[a[2] ?? ""]) return JSON.stringify(LISTS[a[2] ?? ""]);
    if (f === "tracker" && a[0] === "unblock") {
      writes.push([f, ...a]);
      return "";
    }
    return fake.exec(f, a);
  };
  const adapter = createLiveAdapter({ exec, now: () => NOW, logOnce: () => undefined, pollMs, ciPollMs: 3_600_000, releasePollMs: 3_600_000 });
  return { adapter, writes, app: createApp(adapter, createDecisionService(adapter, { holdMs: 5 })) };
}
const list = async (app: ReturnType<typeof setup>["app"]) => DecisionListSchema.parse(await (await app.request("/api/decisions")).json()).decisions;

describe("T-52: every row of his shows in Decide", () => {
  it("founder rows show, the stakeholder row does not, a no-question row is lifted from its Decisions note or named in one fix item", async () => {
    const d = await list(setup().app);
    expect(d.map((x) => x.id).sort()).toEqual(["fix-questions", "orbit:T-1", "orbit:T-2", "quartz:T-3"]);
    expect(d.find((x) => x.id === "orbit:T-2")).toMatchObject({ question: "Which voice may it use?", default: "The cheapest one." });
    const fix = d.find((x) => x.id === "fix-questions");
    expect(fix?.kind).toBe("fix-questions");
    expect(fix?.question).toContain("quartz T-5");
    expect(fix?.question).not.toContain("orbit T-2");
  });

  it("a row with no default has an empty default, so the app says 'No default' and take-default is refused", async () => {
    const { app } = setup();
    expect((await list(app)).find((x) => x.id === "quartz:T-3")?.default).toBe("");
    const res = await app.request("/api/decisions/quartz:T-3/default", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(409);
  });

  it("an answer on another project's row calls tracker unblock with that project and his words", async () => {
    const { app, writes } = setup();
    const res = await app.request("/api/decisions/quartz:T-3/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "Frankfurt" }) });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 50));
    expect(writes).toEqual([["tracker", "unblock", "T-3", "--project", "quartz", "--note=Frankfurt"]]);
  });
});

describe("T-52: a new row pushes once", () => {
  it("the poll emits decision.new once per row, and the router queues a repeat of the same id once", async () => {
    const { adapter } = setup(10);
    const events: Event[] = [];
    // The live adapter primes on its first poll; rows that appear after it are the new ones.
    const lists = LISTS.orbit as unknown[];
    const unsub = adapter.subscribe((e) => events.push(e));
    await new Promise((r) => setTimeout(r, 30));
    lists.push(row("T-9", { blocker: "needs founder: Pick a colour?", default: "Blue" }));
    NEEDS.push("orbit T-9 | 0d | New | needs founder: Pick a colour? | default: Blue");
    await new Promise((r) => setTimeout(r, 60));
    unsub();
    const router = createPushRouter({ subs: { list: () => [], remove: () => undefined, add: () => undefined } as never, telegram: { send: async () => undefined } as never });
    const fresh = events.filter((e) => e.type === "decision.new");
    expect(fresh.map((e) => (e.type === "decision.new" ? e.decision.id : ""))).toEqual(["orbit:T-9"]);
    for (const e of fresh) router.ingest(e);
    for (const e of fresh) expect(router.ingest(e)).toBe(false);
    NEEDS.pop();
    lists.pop();
  });
});
