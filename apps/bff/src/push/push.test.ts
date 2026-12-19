import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import webpush from "web-push";
import { describe, expect, it, vi } from "vitest";
import type { Event, PushPayload, PushSubscription } from "@founderos/contract";
import { createMockAdapter } from "../adapters/mock.js";
import { createApp } from "../app.js";

import { createPushRouter, digest } from "./router.js";
import type { PushSender } from "./sender.js";
import { createSubscriptionStore } from "./subscribe.js";
import { loadVapid } from "./vapid.js";

const MIN = 60_000;
const T0 = Date.parse("2026-12-01T12:00:00Z");
const sub = (n: number): PushSubscription => ({ endpoint: `https://push.example/${n}`, keys: { p256dh: "k", auth: "a" } });
const decision = (id: string, title = `Q ${id}`): Event => ({
  type: "decision.new",
  at: "2026-12-01T12:00:00Z",
  decision: { id, projectId: "p", taskId: "T-1", title, question: "?", default: "d", reason: "other", reversible: true, askedAt: "2026-12-01T12:00:00Z", status: "waiting" },
});
const red = (n: number): Event => ({ type: "ci.red", at: "2026-12-01T12:00:00Z", projectId: "p", pr: { number: n, title: "Fix login", url: `https://github.com/x/y/pull/${n}` } });

const BOTH = ["decision", "ci"] as const;
/** fallbackKinds defaults to BOTH here so the fallback mechanics stay tested; the T-75 block tests the real default. */
function setup(opts: { file?: string; withSub?: boolean; appBaseUrl?: string; fallbackKinds?: readonly ("decision" | "ci")[] } = {}) {
  const sent: PushPayload[] = [];
  const sender: PushSender = async (_s, p) => (sent.push(p), "sent");
  const subs = createSubscriptionStore();
  if (opts.withSub !== false) subs.add(sub(1));
  const telegram = vi.fn<(text: string) => Promise<void>>(async () => {});
  const router = createPushRouter({ sender, subs, telegram, file: opts.file, appBaseUrl: opts.appBaseUrl, fallbackKinds: opts.fallbackKinds ?? BOTH });
  return { router, sent, telegram, subs };
}

describe("vapid", () => {
  it("is off without all three env values", () => {
    expect(loadVapid({})).toBeUndefined();
    expect(loadVapid({ VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b" })).toBeUndefined();
    expect(loadVapid({ VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b", VAPID_SUBJECT: "mailto:x@example.invalid" })).toEqual({
      publicKey: "a", privateKey: "b", subject: "mailto:x@example.invalid",
    });
  });
  it("accepts keys generated at runtime", () => {
    const k = webpush.generateVAPIDKeys();
    expect(() => webpush.setVapidDetails("mailto:x@example.invalid", k.publicKey, k.privateKey)).not.toThrow();
  });
});

describe("digest", () => {
  it("opens Decide for decisions and the PR for one red CI", () => {
    expect(digest([["a", { kind: "decision", text: "Pick one", url: "/decide", queuedAt: 0 }]])).toMatchObject({ url: "/decide", body: "Decision waiting: Pick one" });
    expect(digest([["c", { kind: "ci", text: "CI red on #7 Fix", url: "https://gh/pull/7", queuedAt: 0 }]])).toMatchObject({ url: "https://gh/pull/7" });
  });
});

describe("T-66 telegram fallback text", () => {
  const COMMAND = /(^|\s)\/[a-z]/;
  async function fallback(events: Event[], appBaseUrl?: string): Promise<string> {
    const { router, telegram } = setup({ appBaseUrl });
    for (const e of events) router.ingest(e);
    await router.tick(T0);
    await router.tick(T0 + 30 * MIN);
    expect(telegram).toHaveBeenCalledTimes(1);
    return telegram.mock.calls[0]![0];
  }
  it("carries a tappable https link to /decide when the app URL is set", async () => {
    const text = await fallback([decision("d1")], "https://app.example.test/");
    expect(text).toContain("Open https://app.example.test/decide");
    expect(text).not.toMatch(COMMAND);
    const ci = await fallback([red(1), red(2)], "https://app.example.test");
    expect(ci).toContain("https://app.example.test/decide");
    expect(ci).not.toMatch(COMMAND);
  });
  it("names the place in words, with no /command token, when no app URL is set", async () => {
    for (const events of [[decision("d1")], [decision("d1"), decision("d2")], [red(1), red(2)]]) {
      const text = await fallback(events);
      expect(text).toContain("Open the FounderOS app, Decide tab");
      expect(text).not.toMatch(COMMAND);
    }
  });
  it("keeps an absolute PR link as it is", async () => {
    expect(await fallback([red(7)])).toContain("Open https://github.com/x/y/pull/7");
  });
});

describe("push router", () => {
  it("batches red CI to one push per 10 minutes with a one-line digest", async () => {
    const { router, sent } = setup();
    router.ingest(red(6));
    await router.tick(T0);
    expect(sent).toHaveLength(1);
    router.ingest(red(7));
    router.ingest(red(8));
    await router.tick(T0 + 5 * MIN);
    expect(sent).toHaveLength(1); // held back
    await router.tick(T0 + 10 * MIN);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.body).toBe("CI red in 2 places");
    expect(sent[1]!.body).not.toContain("\n");
    await router.tick(T0 + 25 * MIN);
    expect(sent).toHaveLength(2);
  });

  it("T-52: a decision right after a push is pushed within 5 minutes, as one push for the burst", async () => {
    const { router, sent } = setup();
    router.ingest(decision("d1"));
    await router.tick(T0);
    expect(sent).toHaveLength(1); // the events really ran
    router.ingest(decision("d2"));
    router.ingest(decision("d3"));
    router.ingest(red(7));
    await router.tick(T0 + 2 * MIN);
    expect(sent).toHaveLength(1); // still inside the window: no burst
    await router.tick(T0 + 4.5 * MIN); // 30 s poll + 3 min window + 1 min tick, worst case
    expect(sent).toHaveLength(2);
    expect(sent[1]!.body).toBe("2 decisions waiting, CI red on #7 Fix login");
    expect(sent[1]!.url).toBe("/decide");
    await router.tick(T0 + 9 * MIN);
    expect(sent).toHaveLength(2);
  });

  it("sends red CI alone to the PR url", async () => {
    const { router, sent } = setup();
    router.ingest(red(9));
    await router.tick(T0);
    expect(sent[0]!.url).toBe("https://github.com/x/y/pull/9");
  });

  it("sends an unopened push to Telegram once after 30 minutes", async () => {
    const { router, telegram } = setup();
    router.ingest(decision("d1"));
    await router.tick(T0);
    await router.tick(T0 + 29 * MIN);
    expect(telegram).not.toHaveBeenCalled();
    await router.tick(T0 + 30 * MIN);
    expect(telegram).toHaveBeenCalledTimes(1);
    await router.tick(T0 + 90 * MIN);
    expect(telegram).toHaveBeenCalledTimes(1);
  });

  it("skips Telegram for an opened push", async () => {
    const { router, telegram } = setup();
    router.ingest(decision("d1"));
    await router.tick(T0);
    router.opened(["decision:d1"], T0 + 5 * MIN);
    await router.tick(T0 + 40 * MIN);
    expect(telegram).not.toHaveBeenCalled();
  });

  it("never sends one event id twice, even after a restart", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "push-")), "log.json");
    const a = setup({ file });
    expect(a.router.ingest(decision("d1"))).toBe(true);
    expect(a.router.ingest(decision("d1"))).toBe(false);
    await a.router.tick(T0);
    await a.router.tick(T0 + 31 * MIN);
    await a.router.flush();
    expect(a.sent).toHaveLength(1);
    expect(a.telegram).toHaveBeenCalledTimes(1);

    const b = setup({ file }); // restart
    expect(b.router.ingest(decision("d1"))).toBe(false);
    await b.router.tick(T0 + 120 * MIN);
    expect(b.sent).toHaveLength(0);
    expect(b.telegram).not.toHaveBeenCalled();
  });

  it("falls back to Telegram with no subscriber, and retries a failed Telegram send", async () => {
    const { router, sent, telegram } = setup({ withSub: false });
    router.ingest(decision("d1"));
    await router.tick(T0);
    expect(sent).toHaveLength(0);
    telegram.mockRejectedValueOnce(new Error("down"));
    await router.tick(T0 + 30 * MIN);
    await router.tick(T0 + 31 * MIN);
    expect(telegram).toHaveBeenCalledTimes(2);
    await router.tick(T0 + 40 * MIN);
    expect(telegram).toHaveBeenCalledTimes(2);
  });

  it("drops a subscription the push service reports gone", async () => {
    const subs = createSubscriptionStore();
    subs.add(sub(1));
    const router = createPushRouter({ sender: async () => "gone", subs, telegram: async () => {} });
    router.ingest(decision("d1"));
    await router.tick(T0);
    expect(subs.list()).toEqual([]);
  });

  it("ignores events that are not pushed", () => {
    const { router } = setup();
    expect(router.ingest({ type: "merge", at: "2026-12-01T12:00:00Z", projectId: "p", pr: { number: 1, title: "t", url: "u" } })).toBe(false);
  });
});

describe("push routes", () => {
  const post = (app: ReturnType<typeof createApp>, path: string, body: unknown) =>
    app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("is off and says so without keys, and refuses subscriptions", async () => {
    const { router, subs } = setup();
    const app = createApp(createMockAdapter(), undefined, { push: { subs, router } });
    expect(await (await app.request("/api/health")).json()).toEqual({ ok: true, push: "off" });
    expect(await (await app.request("/api/push/key")).json()).toEqual({ enabled: false });
    expect((await post(app, "/api/push/subscribe", sub(2))).status).toBe(503);
  });

  it("stores a subscription, serves the key, and marks opened", async () => {
    const { router, subs, telegram } = setup({ withSub: false });
    const app = createApp(createMockAdapter(), undefined, { push: { publicKey: "PUB", subs, router } });
    expect(await (await app.request("/api/health")).json()).toEqual({ ok: true, push: "on" });
    expect(await (await app.request("/api/push/key")).json()).toEqual({ enabled: true, publicKey: "PUB" });
    expect((await post(app, "/api/push/subscribe", sub(2))).status).toBe(200);
    expect((await post(app, "/api/push/subscribe", { ...sub(2), endpoint: "http://insecure.example/x" })).status).toBe(400);
    expect((await post(app, "/api/push/subscribe", { nope: 1 })).status).toBe(400);
    expect(subs.list()).toHaveLength(1);
    router.ingest(decision("d1"));
    await router.tick(T0);
    expect((await post(app, "/api/push/opened", { ids: ["decision:d1"] })).status).toBe(200);
    await router.tick(T0 + 60 * MIN);
    expect(telegram).not.toHaveBeenCalled();
    expect((await post(app, "/api/push/unsubscribe", { endpoint: sub(2).endpoint })).status).toBe(200);
    expect(subs.list()).toEqual([]);
  });
});


describe("T-71 one CI red alert per red workflow", () => {
  const wf = (runId: number, o: { workflow?: string; branch?: string; project?: string } = {}): Event => {
    const workflow = o.workflow ?? "Promotion gate";
    const branch = o.branch ?? "beta";
    return { type: "ci.red", at: "2026-12-01T12:00:00Z", projectId: o.project ?? "oplify-api", runId, workflow, branch, run: { title: `${workflow} on ${branch}`, url: `https://github.com/o/r/actions/runs/${runId}` } } as Event;
  };
  const green = (o: { workflow?: string; branch?: string } = {}): Event =>
    ({ type: "ci.green", at: "2026-12-01T13:00:00Z", projectId: "oplify-api", workflow: o.workflow ?? "Promotion gate", branch: o.branch ?? "beta" }) as Event;
  const rows = (file: string) => Object.keys(JSON.parse(readFileSync(file, "utf8")).rows);
  const fileIn = () => join(mkdtempSync(join(tmpdir(), "t71-")), "log.json");

  it("queues one row for 13 red runs of the same workflow and branch (before the fix: 13)", async () => {
    const file = fileIn();
    const { router } = setup({ file });
    const accepted = Array.from({ length: 13 }, (_, i) => router.ingest(wf(100 + i)));
    await router.flush();
    console.log(`T-71 queued rows after 13 red runs: ${rows(file).length}`);
    expect(accepted.filter(Boolean)).toHaveLength(1);
    expect(rows(file)).toHaveLength(1);
  });
  it("keeps other workflows, branches and projects apart", () => {
    const { router } = setup();
    expect(router.ingest(wf(1))).toBe(true);
    expect(router.ingest(wf(2, { workflow: "Staging E2E" }))).toBe(true);
    expect(router.ingest(wf(3, { branch: "main" }))).toBe(true);
    expect(router.ingest(wf(4, { project: "other" }))).toBe(true);
  });
  it("a green event clears it, so the next red alerts again", async () => {
    const { router } = setup();
    expect(router.ingest(wf(1))).toBe(true);
    expect(router.ingest(wf(2))).toBe(false);
    router.ingest(green());
    expect(router.ingest(wf(3))).toBe(true);
    expect(router.ingest(wf(4))).toBe(false);
  });
  it("sends one Telegram fallback with project, workflow, branch and the run link", async () => {
    const { router, telegram } = setup({ appBaseUrl: "https://app.example.test" });
    for (let i = 0; i < 5; i++) router.ingest(wf(100 + i));
    await router.tick(T0);
    await router.tick(T0 + 30 * MIN);
    await router.tick(T0 + 90 * MIN);
    expect(telegram).toHaveBeenCalledTimes(1);
    const text = telegram.mock.calls[0]![0];
    expect(text).toContain("oplify-api");
    expect(text).toContain("Promotion gate");
    expect(text).toContain("beta");
    expect(text).toContain("https://github.com/o/r/actions/runs/100");
  });
  it("a decision fallback names the project and links /decide", async () => {
    const { router, telegram } = setup({ appBaseUrl: "https://app.example.test" });
    router.ingest({ ...(decision("d1", "Pick one") as Extract<Event, { type: "decision.new" }>), decision: { ...(decision("d1", "Pick one") as Extract<Event, { type: "decision.new" }>).decision, projectId: "oplify-api" } });
    await router.tick(T0);
    await router.tick(T0 + 30 * MIN);
    expect(telegram.mock.calls[0]![0]).toContain("oplify-api");
    expect(telegram.mock.calls[0]![0]).toContain("https://app.example.test/decide");
  });

  it("green keeps the row in the log with clearedAt, and a later red replaces it and alerts again", async () => {
    const file = fileIn();
    const { router, sent } = setup({ file });
    expect(router.ingest(wf(1))).toBe(true);
    await router.tick(T0);
    router.ingest(green());
    await router.flush();
    const key = "ci:oplify-api:wf:Promotion gate:beta";
    const cleared = JSON.parse(readFileSync(file, "utf8")).rows[key];
    expect(cleared.clearedAt).toBeTypeOf("number");
    expect(router.ingest(wf(2))).toBe(true);
    await router.flush();
    const row = JSON.parse(readFileSync(file, "utf8")).rows[key];
    expect(rows(file)).toHaveLength(1);
    expect(row.clearedAt).toBeUndefined();
    expect(row.pushedAt).toBeUndefined();
    expect(row.url).toContain("/runs/2");
    await router.tick(T0 + 11 * MIN);
    expect(sent).toHaveLength(2);
  });
  it("a row cleared before the fallback sends no Telegram", async () => {
    const { router, telegram } = setup();
    router.ingest(wf(1));
    await router.tick(T0);
    router.ingest(green());
    await router.tick(T0 + 30 * MIN);
    expect(telegram).not.toHaveBeenCalled();
  });
  it("a row cleared before its push is not pushed", async () => {
    const { router, sent } = setup();
    router.ingest(wf(1));
    router.ingest(green());
    await router.tick(T0);
    expect(sent).toHaveLength(0);
  });
});

describe("T-75 no Telegram fallback for decisions or red CI by default", () => {
  it("an unopened decision and red CI send no Telegram, ever", async () => {
    const { router, telegram, sent } = setup({ fallbackKinds: [] });
    router.ingest(decision("d1"));
    router.ingest(red(1));
    await router.tick(T0);
    await router.tick(T0 + 31 * MIN);
    await router.tick(T0 + 24 * 60 * MIN);
    await router.flush();
    expect(sent).toHaveLength(1); // the web push itself still goes out
    expect(telegram).not.toHaveBeenCalled();
  });
  it("with no subscriber either, still no Telegram", async () => {
    const { router, telegram } = setup({ withSub: false, fallbackKinds: [] });
    router.ingest(decision("d1"));
    await router.tick(T0);
    await router.tick(T0 + 31 * MIN);
    expect(telegram).not.toHaveBeenCalled();
  });
  it("is the router default", async () => {
    const telegram = vi.fn(async () => {});
    const router = createPushRouter({ subs: createSubscriptionStore(), telegram });
    router.ingest(decision("d1"));
    router.ingest(red(2));
    await router.tick(T0);
    await router.tick(T0 + 31 * MIN);
    expect(telegram).not.toHaveBeenCalled();
  });
  it("only the listed kinds fall back", async () => {
    const { router, telegram } = setup({ fallbackKinds: ["ci"] });
    router.ingest(decision("d1"));
    router.ingest(red(3));
    await router.tick(T0);
    await router.tick(T0 + 31 * MIN);
    expect(telegram).toHaveBeenCalledTimes(1);
    expect(telegram.mock.calls[0]![0]).not.toContain("Decision");
  });
});
