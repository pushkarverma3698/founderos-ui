import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DecisionListSchema, DecisionActionResultSchema } from "@founderos/contract";
import { createMockAdapter } from "./adapters/mock.js";
import type { Adapter } from "./adapters/types.js";
import { createApp } from "./app.js";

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
