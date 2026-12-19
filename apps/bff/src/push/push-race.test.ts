import { describe, expect, it, vi } from "vitest";
import type { Event } from "@founderos/contract";
import { createPushRouter } from "./router.js";
import { createSubscriptionStore } from "./subscribe.js";

const red = (id: number): Event => ({ type: "ci.red", at: "2026-12-01T12:00:00Z", projectId: "p", runId: id, workflow: "CI", branch: "beta", run: { title: "CI on beta", url: "https://x/1" } });
const green: Event = { type: "ci.green", at: "2026-12-01T13:00:00Z", projectId: "p", workflow: "CI", branch: "beta" };

describe("ci.green while a send is in flight (T-72)", () => {
  it("push send: the tick resolves and the cleared row stays cleared", async () => {
    const subs = createSubscriptionStore();
    subs.add({ endpoint: "https://push.example/1", keys: { p256dh: "k", auth: "a" } });
    const ref: { router?: ReturnType<typeof createPushRouter> } = {};
    const telegram = vi.fn(async () => {});
    const sender = async () => {
      ref.router?.ingest(green);
      return "sent" as const;
    };
    const router = createPushRouter({ sender, subs, telegram, fallbackKinds: ["ci"] });
    ref.router = router;
    router.ingest(red(1));
    await expect(router.tick(1_000_000)).resolves.toBeUndefined();
    await expect(router.tick(1_000_000 + 31 * 60_000)).resolves.toBeUndefined();
    expect(telegram).not.toHaveBeenCalled();
    expect(router.ingest(red(2))).toBe(true); // re-armed: the next red queues again
  });

  it("telegram send: the tick resolves", async () => {
    const ref: { router?: ReturnType<typeof createPushRouter> } = {};
    const telegram = vi.fn(async () => {
      ref.router?.ingest(green);
    });
    const router = createPushRouter({ subs: createSubscriptionStore(), telegram, fallbackKinds: ["ci"] });
    ref.router = router;
    router.ingest(red(1));
    await router.tick(1_000_000);
    await expect(router.tick(1_000_000 + 31 * 60_000)).resolves.toBeUndefined();
    expect(telegram).toHaveBeenCalledTimes(1);
  });
});
