import { describe, expect, it, vi } from "vitest";
import type { Event, PushPayload } from "@founderos/contract";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import { createPushRouter } from "./push/router.js";
import { createSubscriptionStore } from "./push/subscribe.js";

const START = Date.parse("2026-12-01T12:00:00Z");
const POLL = 1000;

function setup() {
  const fake = createFakeExec();
  const events: Event[] = [];
  const adapter = createLiveAdapter({ exec: fake.exec, now: () => START, pollMs: POLL, ciPollMs: POLL });
  return { fake, events, adapter };
}

describe("ci.red from branch runs", () => {
  it("emits one event per new red run, none for green, cancelled, pre-start or repeat", async () => {
    vi.useFakeTimers();
    try {
      const { adapter, events } = setup();
      const stop = adapter.subscribe((e) => events.push(e));
      await vi.advanceTimersByTimeAsync(POLL * 3);
      const red = events.filter((e) => e.type === "ci.red");
      expect(red).toHaveLength(1); // 9003 only; 9002 green, 9001 before start, 9000 cancelled; later polls repeat it
      expect(red[0]).toMatchObject({ projectId: "lantern", runId: 9003, run: { title: "CI on beta", url: "https://github.com/example-org/lantern/actions/runs/9003" } });
      expect(red[0]).not.toHaveProperty("pr");
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("the router sends exactly one push for it, even across repeat polls", async () => {
    vi.useFakeTimers();
    try {
      const { adapter } = setup();
      const sent: PushPayload[] = [];
      const subs = createSubscriptionStore();
      subs.add({ endpoint: "https://push.example/1", keys: { p256dh: "k", auth: "a" } });
      const router = createPushRouter({ sender: async (_s, p) => (sent.push(p), "sent"), subs, telegram: async () => {} });
      const stop = router.start(adapter);
      await vi.advanceTimersByTimeAsync(POLL * 3);
      expect(sent).toHaveLength(1);
      expect(sent[0]!.body).toBe("CI red in lantern: CI on beta");
      expect(sent[0]!.url).toBe("https://github.com/example-org/lantern/actions/runs/9003");
      stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
