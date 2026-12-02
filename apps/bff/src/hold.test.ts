import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DecisionListSchema, DecisionActionResultSchema } from "@founderos/contract";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createMockAdapter } from "./adapters/mock.js";
import type { Adapter } from "./adapters/types.js";
import { createApp } from "./app.js";
import { createDecisionService } from "./decisions.js";

const post = (path: string, body?: unknown): [string, RequestInit] => [
  path,
  { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) },
];

describe("10 s hold and undo", () => {
  let adapter: Adapter;
  let apply: ReturnType<typeof vi.fn>;
  let app: ReturnType<typeof createApp>;
  const statusOf = async (id: string) =>
    DecisionListSchema.parse(await (await app.request("/api/decisions")).json()).decisions.find((d) => d.id === id);

  beforeEach(() => {
    vi.useFakeTimers();
    const mock = createMockAdapter();
    apply = vi.fn(mock.applyDecision);
    adapter = { ...mock, applyDecision: apply };
    app = createApp(adapter);
  });
  afterEach(() => vi.useRealTimers());

  it("hands the action to the adapter only after 10 s", async () => {
    await app.request(...post("/api/decisions/d-001/answer", { text: "Hosted" }));
    expect((await statusOf("d-001"))?.status).toBe("pending");
    await vi.advanceTimersByTimeAsync(9_999);
    expect(apply).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith("d-001", { kind: "answer", text: "Hosted" });
    expect((await statusOf("d-001"))?.status).toBe("done");
  });

  it("/undo inside the window cancels it and nothing is written", async () => {
    await app.request(...post("/api/decisions/d-001/default"));
    await vi.advanceTimersByTimeAsync(5_000);
    const res = await app.request(...post("/api/decisions/d-001/undo"));
    expect(DecisionActionResultSchema.parse(await res.json())).toMatchObject({ action: "undo", state: "cancelled" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(apply).not.toHaveBeenCalled();
    expect((await statusOf("d-001"))?.status).toBe("waiting");
    expect((await app.request(...post("/api/decisions/d-001/undo"))).status).toBe(409);
  });

  it("a double tap holds one action: the second is refused and undo cancels it all", async () => {
    const [first, second] = await Promise.all([
      app.request(...post("/api/decisions/d-001/default")),
      app.request(...post("/api/decisions/d-001/default")),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect((await app.request(...post("/api/decisions/d-001/undo"))).status).toBe(200);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(apply).not.toHaveBeenCalled();
  });

  it("a write without a JSON content type is refused (415), so the car must send one even for undo", async () => {
    await app.request(...post("/api/decisions/d-001/default"));
    expect((await app.request("/api/decisions/d-001/undo", { method: "POST" })).status).toBe(415);
    expect((await app.request(...post("/api/decisions/d-001/undo", {}))).status).toBe(200);
  });

  it("/undo after the window closes is refused", async () => {
    await app.request(...post("/api/decisions/d-001/default"));
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await app.request(...post("/api/decisions/d-001/undo"))).status).toBe(409);
  });

  it("later snoozes in the BFF for 4 h and never reaches the adapter", async () => {
    await app.request(...post("/api/decisions/d-002/later"));
    await vi.advanceTimersByTimeAsync(10_000);
    const snoozed = await statusOf("d-002");
    expect(snoozed?.status).toBe("snoozed");
    expect(Date.parse(snoozed?.snoozedUntil ?? "") - Date.now()).toBe(4 * 3_600_000);
    await vi.advanceTimersByTimeAsync(4 * 3_600_000);
    expect((await statusOf("d-002"))?.status).toBe("waiting");
    expect(apply).not.toHaveBeenCalled();
  });

  it("snoozed decisions leave the project's waiting count", async () => {
    const before = await (await app.request("/api/projects/lantern")).json();
    await app.request(...post("/api/decisions/d-002/later"));
    await vi.advanceTimersByTimeAsync(10_000);
    const after = await (await app.request("/api/projects/lantern")).json();
    expect((after as { decisionsWaiting: number }).decisionsWaiting).toBe((before as { decisionsWaiting: number }).decisionsWaiting - 1);
  });
});

describe("T-29: write in flight and missing default", () => {
  const slowApp = (holdMs = 20, defaultText = "Hosted") => {
    const mock = createMockAdapter();
    let release!: () => void;
    let stall: Promise<void> | undefined;
    const gate = new Promise<void>((r) => (release = r));
    const apply = vi.fn(async (id: string, a: Parameters<Adapter["applyDecision"]>[1]) => {
      await gate;
      return mock.applyDecision(id, a);
    });
    const adapter: Adapter = {
      ...mock,
      applyDecision: apply,
      listDecisions: async () => {
        const rows = (await mock.listDecisions()).map((d) => (d.id === "d-003" ? { ...d, default: defaultText } : d));
        await stall;
        return rows;
      },
    };
    const stallList = (): (() => void) => {
      let go!: () => void;
      stall = new Promise<void>((r) => (go = r));
      return go;
    };
    return { app: createApp(adapter, createDecisionService(adapter, { holdMs })), apply, release, stallList };
  };
  const ok = (r: Response) => r.status;

  it("a second answer while the write runs is 409 and the write runs once; undo is 409", async () => {
    const { app, apply, release } = slowApp();
    expect(ok(await app.request(...post("/api/decisions/d-001/answer", { text: "A" })))).toBe(200);
    await new Promise((r) => setTimeout(r, 60));
    expect(apply).toHaveBeenCalledTimes(1);
    expect(ok(await app.request(...post("/api/decisions/d-001/answer", { text: "B" })))).toBe(409);
    expect(ok(await app.request(...post("/api/decisions/d-001/undo")))).toBe(409);
    release();
    await new Promise((r) => setTimeout(r, 10));
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("a failed write leaves the decision waiting and answerable again", async () => {
    const mock = createMockAdapter();
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let fail = true;
    const flaky: Adapter = { ...mock, applyDecision: async (id, a) => { if (fail) throw new Error("boom"); return mock.applyDecision(id, a); } };
    const app = createApp(flaky, createDecisionService(flaky, { holdMs: 5 }));
    await app.request(...post("/api/decisions/d-001/answer", { text: "A" }));
    await new Promise((r) => setTimeout(r, 40));
    fail = false;
    expect(ok(await app.request(...post("/api/decisions/d-001/answer", { text: "A" })))).toBe(200);
    err.mockRestore();
  });

  it.each(["", "none: ask the founder", "None"])("default on a card with default %j is 409 and nothing is held", async (def) => {
    const { app, apply } = slowApp(5, def);
    const res = await app.request(...post("/api/decisions/d-003/default"));
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/no default/);
    expect(ok(await app.request(...post("/api/decisions/d-003/undo")))).toBe(409);
    await new Promise((r) => setTimeout(r, 30));
    expect(apply).not.toHaveBeenCalled();
    expect(ok(await app.request(...post("/api/decisions/d-003/later")))).toBe(200);
  });

  it("a second answer whose list() was read mid-write but returns after it settles is still 409", async () => {
    const { app, apply, release, stallList } = slowApp();
    await app.request(...post("/api/decisions/d-001/answer", { text: "A" }));
    await new Promise((r) => setTimeout(r, 60));
    const unstall = stallList();
    const second = app.request(...post("/api/decisions/d-001/answer", { text: "B" }));
    await new Promise((r) => setTimeout(r, 10));
    release();
    await new Promise((r) => setTimeout(r, 10));
    unstall();
    expect((await second).status).toBe(409);
    await new Promise((r) => setTimeout(r, 60));
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("live adapter: one unblock for two answers mid-write, and a missing default is refused", async () => {
    const fake = createFakeExec();
    let unblocks = 0;
    const live = createLiveAdapter({
      exec: async (f, a) => {
        if (f === "tracker" && a[0] === "unblock") {
          unblocks++;
          await new Promise((r) => setTimeout(r, 150));
        }
        return fake.exec(f, a);
      },
    });
    const app = createApp(live, createDecisionService(live, { holdMs: 20 }));
    expect((await app.request(...post("/api/decisions/lantern:T-4/answer", { text: "Hosted" }))).status).toBe(200);
    await new Promise((r) => setTimeout(r, 60));
    expect((await app.request(...post("/api/decisions/lantern:T-4/answer", { text: "Self-hosted" }))).status).toBe(409);
    await new Promise((r) => setTimeout(r, 300));
    expect(unblocks).toBe(1);
    expect((await app.request(...post("/api/decisions/lantern:T-7/default"))).status).toBe(409);
  });
});
