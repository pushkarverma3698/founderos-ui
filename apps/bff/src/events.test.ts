import { afterEach, describe, expect, it, vi } from "vitest";
import { EventSchema } from "@founderos/contract";
import type { Event } from "@founderos/contract";
import { createMockAdapter } from "./adapters/mock.js";
import { createApp } from "./app.js";
import { RELEASE_AFTER_MS } from "./routes/events.js";

afterEach(() => vi.useRealTimers());

describe("mock event stream", () => {
  it("emits a run start, a merge and a new decision on a steady beat", async () => {
    vi.useFakeTimers();
    const adapter = createMockAdapter({ eventEveryMs: 3000 });
    const seen: Event[] = [];
    const stop = adapter.subscribe((e) => seen.push(EventSchema.parse(e)));
    await vi.advanceTimersByTimeAsync(9_000);
    stop();
    expect(seen.map((e) => e.type)).toEqual(["run.started", "merge", "decision.new"]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(seen).toHaveLength(3);
    const decisions = await adapter.listDecisions();
    expect(decisions.some((d) => d.id.startsWith("d-live-"))).toBe(true);
  });

  it("GET /api/events streams SSE frames that parse as Events", async () => {
    let listener: ((e: Event) => void) | undefined;
    const mock = createMockAdapter();
    const app = createApp({ ...mock, subscribe: (l) => ((listener = l), () => (listener = undefined)) });
    const res = await app.request("/api/events");
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body?.getReader();
    if (!reader) throw new Error("no body");
    await vi.waitFor(() => expect(listener).toBeDefined());
    const [decision] = await mock.listDecisions();
    if (!decision) throw new Error("no decisions");
    listener?.({ type: "decision.new", at: new Date().toISOString(), decision });
    const text = new TextDecoder();
    let buf = "";
    while (!buf.includes("event: decision.new")) buf += text.decode((await reader.read()).value, { stream: true });
    const data = buf.split("\n").find((l, i, a) => a[i - 1]?.startsWith("event: decision.new") && l.startsWith("data: "));
    expect(EventSchema.parse(JSON.parse((data ?? "").slice(6))).type).toBe("decision.new");
    await reader.cancel();
  });

  it("replays what a reconnecting client missed, from Last-Event-ID", async () => {
    let listener: ((e: Event) => void) | undefined;
    const mock = createMockAdapter();
    const app = createApp({ ...mock, subscribe: (l) => ((listener = l), () => (listener = undefined)) });
    const first = await app.request("/api/events");
    await vi.waitFor(() => expect(listener).toBeDefined());
    const at = new Date().toISOString();
    const merge = (n: number): Event => ({ type: "merge", at, projectId: "lantern", pr: { number: n, title: `PR ${n}`, url: "https://example.invalid/p" } });
    listener?.(merge(1));
    listener?.(merge(2));
    listener?.(merge(3));
    await first.body?.cancel();
    const res = await app.request("/api/events", { headers: { "Last-Event-ID": "1" } });
    const reader = res.body?.getReader();
    if (!reader) throw new Error("no body");
    const text = new TextDecoder();
    let buf = "";
    while (!buf.includes("event: ready")) buf += text.decode((await reader.read()).value, { stream: true });
    await reader.cancel();
    expect(buf).toContain("id: 2");
    expect(buf).toContain("id: 3");
    expect(buf).not.toContain("id: 1\n");
  });

  it("releases the adapter a few seconds after the last client leaves", async () => {
    vi.useFakeTimers();
    let listening = 0;
    const mock = createMockAdapter();
    const app = createApp({ ...mock, subscribe: () => ((listening += 1), () => (listening -= 1)) });
    const res = await app.request("/api/events");
    const reader = res.body?.getReader();
    if (!reader) throw new Error("no body");
    await reader.read();
    expect(listening).toBe(1);
    await reader.cancel();
    await vi.advanceTimersByTimeAsync(RELEASE_AFTER_MS - 1000);
    expect(listening).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(listening).toBe(0);
  });
});
