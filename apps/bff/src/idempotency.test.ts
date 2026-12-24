import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockAdapter } from "./adapters/mock.js";
import { createApp } from "./app.js";
import { createJournalStore } from "./journal.js";

const send = (app: ReturnType<typeof createApp>, path: string, key?: string, body?: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { "idempotency-key": key } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe("Idempotency-Key on decision actions", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("a retried key returns the first result and writes once", async () => {
    const mock = createMockAdapter();
    const apply = vi.fn(mock.applyDecision);
    const app = createApp({ ...mock, applyDecision: apply });
    const first = await send(app, "/api/decisions/d-001/answer", "k-1", { text: "Hosted" });
    expect(first.status).toBe(200);
    const retry = await send(app, "/api/decisions/d-001/answer", "k-1", { text: "Hosted" });
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual(await first.json());
    await vi.advanceTimersByTimeAsync(10_000);
    expect(apply).toHaveBeenCalledTimes(1);
    // After the write is done the same key still replays, it does not turn into a 409.
    expect((await send(app, "/api/decisions/d-001/answer", "k-1", { text: "Hosted" })).status).toBe(200);
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("without a key a second answer is still refused", async () => {
    const app = createApp(createMockAdapter());
    expect((await send(app, "/api/decisions/d-001/later")).status).toBe(200);
    expect((await send(app, "/api/decisions/d-001/later")).status).toBe(409);
  });

  it("a different key on the same decision is a new request, so it gets the 409", async () => {
    const app = createApp(createMockAdapter());
    expect((await send(app, "/api/decisions/d-001/later", "a")).status).toBe(200);
    expect((await send(app, "/api/decisions/d-001/later", "b")).status).toBe(409);
  });

  it("the same key on another decision is not a replay", async () => {
    const app = createApp(createMockAdapter());
    expect((await send(app, "/api/decisions/d-001/later", "k")).status).toBe(200);
    expect((await send(app, "/api/decisions/d-002/later", "k")).status).toBe(200);
  });
});

describe("journal and Idempotency-Key replays (T-81)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("a key resent after Undo holds nothing and journals nothing", async () => {
    const journal = createJournalStore();
    const app = createApp(createMockAdapter(), undefined, { journal });
    expect((await send(app, "/api/decisions/d-001/later", "K")).status).toBe(200);
    expect(journal.list("local")).toHaveLength(1);
    expect((await send(app, "/api/decisions/d-001/undo")).status).toBe(200);
    expect(journal.list("local")).toHaveLength(0);
    expect((await send(app, "/api/decisions/d-001/later", "K")).status).toBe(200);
    expect(journal.list("local")).toHaveLength(0);
  });

  it("I did it resent after Undo journals nothing either", async () => {
    const journal = createJournalStore();
    const app = createApp(createMockAdapter({ todos: true }), undefined, { journal });
    const list = (await (await app.request("/api/decisions")).json()) as { decisions: { id: string; kind: string; status: string }[] };
    const id = list.decisions.find((d) => d.kind === "todo" && d.status === "waiting")?.id ?? "";
    expect((await send(app, `/api/decisions/${id}/done`, "K")).status).toBe(200);
    expect((await send(app, `/api/decisions/${id}/undo`)).status).toBe(200);
    expect((await send(app, `/api/decisions/${id}/done`, "K")).status).toBe(200);
    expect(journal.list("local")).toHaveLength(0);
  });

  it("a real repeat on the same decision keeps both entries", () => {
    const j = createJournalStore();
    const e = { command: "later" as const, decisionId: "d1", channel: "button" as const, outcome: "ok", at: new Date().toISOString() };
    j.add("u", { ...e, id: "first" });
    j.add("u", { ...e, id: "second" });
    expect(j.list("u").map((x) => x.id)).toEqual(["first", "second"]);
  });
});
