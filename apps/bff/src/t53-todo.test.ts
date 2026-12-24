import { describe, expect, it } from "vitest";
import { DecisionListSchema, type Event } from "@founderos/contract";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import { createMockAdapter } from "./adapters/mock.js";
import { createApp } from "./app.js";
import { createDecisionService } from "./decisions.js";
import { createPushRouter } from "./push/router.js";

const NOW = Date.parse("2026-12-03T02:00:00Z");
const row = (task: string, o: Record<string, string>) => ({ task, title: `Title ${task}`, status: "Blocked", asked: "2026-12-01T08:00Z", reversible: "yes", default: "", notes: "", ...o });
const NEEDS = [
  "orbit T-1 | 2d | Make a token | needs founder: Make a token at https://example.invalid/t. Put it in ~/.config/orbit/x.env. | no default",
  "orbit T-2 | 2d | A question | needs founder: May the agent rename it? | default: Yes",
];
const LIST = [
  row("T-1", { blocker: "needs founder: Make a token at https://example.invalid/t. Put it in ~/.config/orbit/x.env." }),
  row("T-2", { blocker: "needs founder: May the agent rename it?", default: "Yes" }),
];

function setup() {
  const fake = createFakeExec();
  const writes: string[][] = [];
  const exec: typeof fake.exec = async (f, a) => {
    if (f === "tracker" && a[0] === "needs") return JSON.stringify(NEEDS);
    if (f === "tracker" && a[0] === "list" && a[2] === "orbit") return JSON.stringify(LIST);
    if (f === "tracker" && (a[0] === "unblock" || a[0] === "note")) {
      writes.push([f, ...a]);
      return "";
    }
    return fake.exec(f, a);
  };
  const adapter = createLiveAdapter({ exec, now: () => NOW, logOnce: () => undefined, ciPollMs: 3_600_000, releasePollMs: 3_600_000 });
  return { adapter, writes, app: createApp(adapter, createDecisionService(adapter, { holdMs: 5 })) };
}
const list = async (app: ReturnType<typeof setup>["app"]) => DecisionListSchema.parse(await (await app.request("/api/decisions")).json()).decisions;
const post = (app: ReturnType<typeof setup>["app"], path: string, body?: unknown) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const settle = () => new Promise((r) => setTimeout(r, 40));

describe("T-53 to-dos (live)", () => {
  it("lists the action row as a to-do with steps, link and where; the question stays a question", async () => {
    const d = await list(setup().app);
    expect(d.find((x) => x.taskId === "T-1")).toMatchObject({ kind: "todo", url: "https://example.invalid/t", where: "~/.config/orbit/x.env" });
    expect(d.find((x) => x.taskId === "T-2")?.kind).toBeUndefined();
  });

  it("I did it unblocks with 'done by Pushkar <time>'", async () => {
    const { app, writes } = setup();
    expect((await post(app, "/api/decisions/orbit:T-1/done")).status).toBe(200);
    await settle();
    expect(writes).toEqual([["tracker", "unblock", "T-1", "--project", "orbit", "--note=done by Pushkar 2026-12-03T02:00:00.000Z"]]);
  });

  it("Can't records a note, never unblocks, and hides the row", async () => {
    const { app, writes } = setup();
    expect((await post(app, "/api/decisions/orbit:T-1/cant", { text: "no card" })).status).toBe(200);
    await settle();
    expect(writes).toHaveLength(1);
    expect(writes[0]?.slice(0, 5)).toEqual(["tracker", "note", "T-1", "--project", "orbit"]);
    expect(writes[0]?.at(-1)).toContain("no card");
    expect((await list(app)).find((x) => x.taskId === "T-1")?.status).not.toBe("waiting");
  });

  it("Later snoozes the to-do and writes nothing", async () => {
    const { app, writes } = setup();
    expect((await post(app, "/api/decisions/orbit:T-1/later")).status).toBe(200);
    await settle();
    expect(writes).toEqual([]);
    expect((await list(app)).find((x) => x.taskId === "T-1")?.status).toBe("snoozed");
  });

  it("a bounced to-do comes back waiting with what the routine found", async () => {
    let t = NOW;
    let blocked = true;
    let blocker = "needs founder: Make a token at https://example.invalid/t. Put it in ~/.config/orbit/x.env.";
    const fake = createFakeExec();
    const exec: typeof fake.exec = async (f, a) => {
      if (f === "tracker" && a[0] === "needs") return JSON.stringify(blocked ? [`orbit T-1 | 2d | Make a token | ${blocker} | no default`] : []);
      if (f === "tracker" && a[0] === "list" && a[2] === "orbit") return JSON.stringify(blocked ? [row("T-1", { blocker })] : []);
      if (f === "tracker" && a[0] === "unblock") { blocked = false; return ""; }
      return fake.exec(f, a);
    };
    const adapter = createLiveAdapter({ exec, now: () => t, logOnce: () => undefined, ciPollMs: 3_600_000, releasePollMs: 3_600_000 });
    const app = createApp(adapter, createDecisionService(adapter, { holdMs: 5, now: () => t }));
    expect((await post(app, "/api/decisions/orbit:T-1/done")).status).toBe(200);
    await settle();
    t += 10 * 60_000;
    expect((await list(app)).find((x) => x.taskId === "T-1")?.status).toBe("done");
    // The routine checks it, finds it still broken and blocks the row again with what it found.
    blocked = true;
    blocker = "needs founder: The new token is rejected too. Make another token and put it on the server.";
    t += 10 * 60_000;
    const back = (await list(app)).find((x) => x.taskId === "T-1");
    expect(back).toMatchObject({ status: "waiting", kind: "todo" });
    expect(back?.question).toContain("rejected too");
  });

  it("a to-do still takes a typed reply (a pasted result, an address, a choice)", async () => {
    const { app, writes } = setup();
    expect((await post(app, "/api/decisions/orbit:T-1/answer", { text: "it printed OK" })).status).toBe(200);
    await settle();
    expect(writes).toEqual([["tracker", "unblock", "T-1", "--project", "orbit", "--note=it printed OK"]]);
  });

  it("done and cant are refused for a plain question", async () => {
    const { app, writes } = setup();
    expect((await post(app, "/api/decisions/orbit:T-2/done")).status).toBe(409);
    expect((await post(app, "/api/decisions/orbit:T-2/cant", {})).status).toBe(409);
    expect(writes).toEqual([]);
  });

  it("a new to-do pushes once, through the decision.new event and the router's dedupe", async () => {
    const fake = createFakeExec();
    const needs = [...NEEDS.slice(1)];
    const rows = [LIST[1]];
    const exec: typeof fake.exec = async (f, a) => {
      if (f === "tracker" && a[0] === "needs") return JSON.stringify(needs);
      if (f === "tracker" && a[0] === "list" && a[2] === "orbit") return JSON.stringify(rows);
      return fake.exec(f, a);
    };
    const adapter = createLiveAdapter({ exec, now: () => NOW, logOnce: () => undefined, pollMs: 10, ciPollMs: 3_600_000, releasePollMs: 3_600_000 });
    const events: Event[] = [];
    const unsub = adapter.subscribe((e) => events.push(e));
    await new Promise((r) => setTimeout(r, 30));
    needs.push(NEEDS[0]!);
    rows.push(LIST[0]);
    await new Promise((r) => setTimeout(r, 60));
    unsub();
    const fresh = events.filter((e) => e.type === "decision.new");
    expect(fresh.map((e) => (e.type === "decision.new" ? `${e.decision.id} ${e.decision.kind}` : ""))).toEqual(["orbit:T-1 todo"]);
    const router = createPushRouter({ subs: { list: () => [], remove: () => undefined, add: () => undefined } as never, telegram: { send: async () => undefined } as never });
    for (const e of fresh) router.ingest(e);
    for (const e of fresh) expect(router.ingest(e)).toBe(false);
  });
});

describe("T-53 to-dos (mock)", () => {
  it("has to-dos, and I did it, Can't and Later all work", async () => {
    const adapter = createMockAdapter({ now: () => NOW, todos: true });
    const app = createApp(adapter, createDecisionService(adapter, { holdMs: 5 }));
    const todos = (await list(app)).filter((d) => d.kind === "todo");
    expect(todos.length).toBe(2);
    const [a, b] = todos;
    expect((await post(app, `/api/decisions/${a!.id}/done`)).status).toBe(200);
    expect((await post(app, `/api/decisions/${b!.id}/cant`, { text: "no card yet" })).status).toBe(200);
    await settle();
    const after = await list(app);
    expect(after.find((d) => d.id === a!.id)?.status).toBe("done");
    expect(after.find((d) => d.id === b!.id)?.status).toBe("done");
  });

  it("Later snoozes a mock to-do", async () => {
    const adapter = createMockAdapter({ now: () => NOW, todos: true });
    const app = createApp(adapter, createDecisionService(adapter, { holdMs: 5 }));
    const t = (await list(app)).find((d) => d.kind === "todo")!;
    expect((await post(app, `/api/decisions/${t.id}/later`)).status).toBe(200);
    await settle();
    expect((await list(app)).find((d) => d.id === t.id)?.status).toBe("snoozed");
  });
});
