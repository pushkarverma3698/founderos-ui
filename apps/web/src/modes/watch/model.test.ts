import { afterEach, describe, expect, it, vi } from "vitest";
import type { Decision, Event, Project, Run } from "@founderos/contract";
import { applyEvent, emptyState, factsFor, ringSlot, type WatchState } from "./model.js";
import { connectEvents, parseFrame, type Source } from "../../events.js";

const at = "2026-12-02T10:00:00.000Z";
const project: Project = { id: "lantern", name: "Lantern", repo: "x/lantern", decisionsWaiting: 0, ciState: "green" };
const run = (id: string, state: Run["state"]): Run => ({ id, projectId: "lantern", routine: "nightly-build", startedAt: at, state, prs: [], ci: "green" });
const decision = (id: string, status: Decision["status"]): Decision => ({
  id, projectId: "lantern", taskId: "T-1", title: "Q", question: "?", default: "Go", reason: "other", reversible: true, askedAt: at, status,
});
const merge = (n: number): Event => ({ type: "merge", at, projectId: "lantern", pr: { number: n, title: "t", url: "https://example.invalid/p" } });
const base: WatchState = { ...emptyState, projects: [project] };

describe("watch model", () => {
  it("a ci.red run event is ignored and has no pr", () => {
    const red: Event = { type: "ci.red", at, projectId: "lantern", runId: 9, run: { title: "CI on beta", url: "https://example.invalid/r" } };
    expect(parseFrame(JSON.stringify(red))?.type).toBe("ci.red");
    expect(applyEvent(base, red)).toBe(base);
  });

  it("one merge event is one pulse, and a replayed merge is not a second", () => {
    const once = applyEvent(base, merge(7));
    expect(once.merges).toBe(1);
    expect(once.pulses.lantern).toBe(1);
    expect(applyEvent(once, merge(7))).toBe(once);
    expect(applyEvent(once, merge(8)).pulses.lantern).toBe(2);
  });

  it("counts running builders and waiting decisions per project", () => {
    let s = applyEvent(base, { type: "run.started", at, run: run("r1", "running") });
    s = applyEvent(s, { type: "decision.new", at, decision: decision("d1", "waiting") });
    s = { ...s, runs: [...s.runs, run("r0", "ok")], decisions: [...s.decisions, decision("d0", "done")] };
    const f = factsFor(s, project);
    expect(f.running.map((r) => r.id)).toEqual(["r1"]);
    expect(f.waiting.map((d) => d.id)).toEqual(["d1"]);
  });

  it("puts the first node at the top of the ring and keeps every node on screen", () => {
    expect(ringSlot(0, 4).y).toBeLessThan(ringSlot(2, 4).y);
    for (let i = 0; i < 20; i++) {
      const { x, y } = ringSlot(i, 20);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(100);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(100);
    }
  });
});

describe("events client", () => {
  afterEach(() => vi.useRealTimers());

  it("parses a frame and drops junk", () => {
    expect(parseFrame(JSON.stringify(merge(1)))?.type).toBe("merge");
    expect(parseFrame("nope")).toBeNull();
    expect(parseFrame('{"type":"other"}')).toBeNull();
  });

  it("reopens with the last event id after the browser gives up", () => {
    const urls: string[] = [];
    const sources: Array<Source & { fire(type: string, data: unknown, id?: string): void }> = [];
    const make = (url: string) => {
      urls.push(url);
      const fns = new Map<string, (e: MessageEvent) => void>();
      const s = {
        readyState: 1,
        onerror: null as Source["onerror"],
        addEventListener: (t: string, f: (e: MessageEvent) => void) => void fns.set(t, f),
        close: () => void (s.readyState = 2),
        fire: (t: string, data: unknown, id = "") => fns.get(t)?.(new MessageEvent(t, { data: JSON.stringify(data), lastEventId: id })),
      };
      sources.push(s);
      return s;
    };
    const seen: Event[] = [];
    const statuses: string[] = [];
    vi.useFakeTimers();
    const stop = connectEvents((e) => seen.push(e), (st) => statuses.push(st), { make });
    sources[0]?.fire("merge", merge(1), "41");
    if (sources[0]) sources[0].readyState = 2;
    sources[0]?.onerror?.(new Event("error"));
    vi.advanceTimersByTime(2500);
    stop();
    expect(seen).toHaveLength(1);
    expect(urls).toEqual(["/api/events", "/api/events?lastEventId=41"]);
    expect(statuses).toContain("reconnecting");
  });
});
