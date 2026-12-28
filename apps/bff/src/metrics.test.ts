import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DecisionSchema, MetricsSchema, type Decision } from "@founderos/contract";
import { createMockAdapter } from "./adapters/mock.js";
import { createApp } from "./app.js";
import { computeMetrics, createMetricsStore, median, startMetricsPoll, withMetrics } from "./metrics.js";

const H = 3_600_000;
const D = 24 * H;
const NOW = Date.parse("2026-12-01T12:00:00Z");
const row = (askedAgo: number, answeredAgo?: number) => ({
  askedAt: NOW - askedAgo,
  ...(answeredAgo === undefined ? {} : { answeredAt: NOW - answeredAgo }),
});

describe("computeMetrics", () => {
  it("is empty when nothing happened", () => {
    const m = computeMetrics({}, NOW);
    expect(m).toMatchObject({ waiting: 0, medianMs: null, previousMedianMs: null, changeMs: null, answered: 0 });
    expect(m.summary).toBe("No decisions answered in the last 7 days");
  });

  it("counts waiting and takes a one-row week as its own median", () => {
    const m = computeMetrics({ a: row(5 * H), b: row(2 * H, H), c: row(1 * H) }, NOW);
    expect(m.waiting).toBe(2);
    expect(m.medianMs).toBe(H);
    expect(m.previousMedianMs).toBeNull();
    expect(m.changeMs).toBeNull();
    expect(m.summary).toBe("Median answer time 1h");
  });

  it("averages the middle pair for an even count", () => {
    const m = computeMetrics({ a: row(2 * H, 1 * H), b: row(4 * H, 1 * H), c: row(6 * H, 1 * H), d: row(10 * H, 1 * H) }, NOW);
    expect(m.medianMs).toBe(4 * H); // 1h, 3h, 5h, 9h -> (3h + 5h) / 2
  });

  it("compares with the week before and says down from", () => {
    const m = computeMetrics({ now1: row(3 * H, 0.5 * H), old1: row(8 * D + 9 * H, 8 * D) }, NOW);
    expect(m.medianMs).toBe(2.5 * H);
    expect(m.previousMedianMs).toBe(9 * H);
    expect(m.changeMs).toBe(-6.5 * H);
    expect(m.summary).toBe("Median answer time 2h, down from 9h");
  });

  it("says up when slower, and ignores answers older than 14 days", () => {
    const m = computeMetrics({ a: row(9 * H, 0), b: row(8 * D + 1 * H, 8 * D), c: row(20 * D + 99 * H, 20 * D) }, NOW);
    expect(m.summary).toBe("Median answer time 9h, up from 1h");
    expect(m.answered).toBe(1);
  });

  it("handles an empty current week with a busy previous one", () => {
    const m = computeMetrics({ a: row(8 * D + H, 8 * D) }, NOW);
    expect(m.medianMs).toBeNull();
    expect(m.previousMedianMs).toBe(H);
    expect(m.changeMs).toBeNull();
  });

  it("median of odd, even and empty", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 10])).toBe(2.5);
  });
});

const dec = (id: string, status: Decision["status"], askedAt = new Date(NOW - H).toISOString()): Decision => ({
  id, projectId: "p", taskId: "T-1", title: "t", question: "q", default: "d", reason: "other", reversible: true, askedAt, status,
});

describe("metrics store", () => {
  it("records asked once, answered when a known decision stops waiting or disappears", () => {
    let t = NOW;
    const store = createMetricsStore(undefined, () => t);
    store.observe([dec("a", "waiting"), dec("b", "waiting"), dec("old", "done")]);
    expect(Object.keys(store.snapshot()).sort()).toEqual(["a", "b"]);
    expect(store.snapshot().a).toEqual({ askedAt: NOW - H });
    t = NOW + 2 * H;
    store.observe([dec("a", "done", "2020-01-01T00:00:00Z")]); // b vanished, a is done
    expect(store.snapshot().a).toEqual({ askedAt: NOW - H, answeredAt: NOW + 2 * H });
    expect(store.snapshot().b?.answeredAt).toBe(NOW + 2 * H);
    t = NOW + 9 * H;
    store.observe([dec("a", "done")]);
    expect(store.snapshot().a?.answeredAt).toBe(NOW + 2 * H); // first poll wins
  });

  it("falls back to first seen when askedAt is unreadable", () => {
    const store = createMetricsStore(undefined, () => NOW);
    store.observe([dec("a", "waiting", "nope")]);
    expect(store.snapshot().a?.askedAt).toBe(NOW);
  });
});

describe("file and decorator", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "metrics-"));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => vi.useRealTimers());

  it("writes atomically, reloads, and records an applied answer", async () => {
    const file = join(dir, "sub", "metrics.json");
    const store = createMetricsStore(file);
    const adapter = withMetrics(createMockAdapter(), store);
    await adapter.listDecisions();
    await adapter.applyDecision("d-001", { kind: "default" });
    await store.flush();
    const saved = JSON.parse(readFileSync(file, "utf8")) as Record<string, { answeredAt?: number }>;
    expect(saved["d-001"]?.answeredAt).toBeTypeOf("number");
    expect(readdirSync(join(dir, "sub"))).toEqual(["metrics.json"]); // no tmp left behind
    expect(createMetricsStore(file).snapshot()["d-001"]).toEqual(saved["d-001"]);
  });

  it("passes unknown methods through with the adapter as this", async () => {
    const extra = { ...createMockAdapter(), startRoutine: async () => "ok" } as ReturnType<typeof createMockAdapter> & { startRoutine(): Promise<string> };
    const wrapped = withMetrics(extra, createMetricsStore()) as typeof extra;
    expect(await wrapped.startRoutine()).toBe("ok");
  });

  it("GET /api/metrics counts waiting, then records the answer after the 10 s hold", async () => {
    const app = createApp(createMockAdapter());
    const get = async () => MetricsSchema.parse(await (await app.request("/api/metrics")).json());
    const before = await get();
    expect(before.waiting).toBeGreaterThan(0);
    expect(before.medianMs).toBeNull();
    expect((await app.request("/api/decisions/d-001/default", { method: "POST", headers: { "content-type": "application/json" } })).status).toBe(200);
    await vi.advanceTimersByTimeAsync(10_000);
    const after = await get();
    expect(after.waiting).toBe(before.waiting - 1);
    expect(after.answered).toBe(1);
    expect(after.medianMs).not.toBeNull();
    expect(after.summary).toMatch(/^Median answer time /);
  });
});

describe("startMetricsPoll", () => {
  const dec = (id: string): Decision => DecisionSchema.parse({ id, projectId: "p", taskId: "T-1", title: "t", question: "q", default: "d", reason: "other", reversible: true, askedAt: new Date().toISOString(), status: "waiting" });
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("records a new decision and marks it answered when it leaves, with no HTTP call", async () => {
    let list: Decision[] = [];
    const adapter = { ...createMockAdapter(), listDecisions: async () => list };
    const store = createMetricsStore();
    const stop = startMetricsPoll(adapter, store, 30_000);
    await vi.advanceTimersByTimeAsync(0);
    list = [dec("x-1")];
    await vi.advanceTimersByTimeAsync(30_000);
    expect(store.snapshot()["x-1"]?.answeredAt).toBeUndefined();
    expect(Object.keys(store.snapshot())).toEqual(["x-1"]);
    list = [];
    await vi.advanceTimersByTimeAsync(30_000);
    expect(store.snapshot()["x-1"]?.answeredAt).toBeTypeOf("number");
    stop();
  });

  it("shares one store with the HTTP routes: a decision seen by both counts once", async () => {
    const list = [dec("x-2")];
    const adapter = { ...createMockAdapter(), listDecisions: async () => list };
    const store = createMetricsStore();
    const stop = startMetricsPoll(adapter, store, 30_000);
    await vi.advanceTimersByTimeAsync(0);
    const app = createApp(adapter, undefined, { metrics: store });
    await app.request("/api/decisions");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(Object.keys(store.snapshot())).toEqual(["x-2"]);
    expect(computeMetrics(store.snapshot(), Date.now()).waiting).toBe(1);
    stop();
  });

  it("a failing list does not throw or stop the poll", async () => {
    let fail = true;
    const adapter = { ...createMockAdapter(), listDecisions: async () => { if (fail) throw new Error("boom"); return [dec("x-3")]; } };
    const store = createMetricsStore();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const stop = startMetricsPoll(adapter, store, 30_000);
    await vi.advanceTimersByTimeAsync(0);
    fail = false;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(Object.keys(store.snapshot())).toEqual(["x-3"]);
    err.mockRestore();
    stop();
  });
});
