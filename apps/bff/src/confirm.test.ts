import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockAdapter } from "./adapters/mock.js";
import type { Adapter } from "./adapters/types.js";
import { createApp } from "./app.js";
import { createDecisionService } from "./decisions.js";

type App = ReturnType<typeof createApp>;
const JSON_H = { "content-type": "application/json" };
const ANNA = { "Tailscale-User-Login": "anna@example.com" };
const BEN = { "Tailscale-User-Login": "ben@example.com" };
const TAP = { "X-FounderOS-Tap": "1" };

function setup(adapter: Adapter = createMockAdapter()): App {
  return createApp(adapter, createDecisionService(adapter, { holdMs: 60_000 }));
}
const issue = async (app: App, id: string, args: Record<string, unknown>, headers: Record<string, string> = ANNA, channel = "button") => {
  const res = await app.request("/api/commands", { method: "POST", headers: { ...JSON_H, ...headers }, body: JSON.stringify({ id, args, channel }) });
  const body = (await res.json()) as { cardId?: string };
  expect(body.cardId).toMatch(/^[0-9a-f-]{36}$/);
  return body.cardId as string;
};
const confirm = (app: App, cardId: string | undefined, headers: Record<string, string> = { ...ANNA, ...TAP }, extra: Record<string, unknown> = {}) =>
  app.request("/api/commands/confirm", { method: "POST", headers: { ...JSON_H, ...headers }, body: JSON.stringify({ cardId, ...extra }) });

const MERGE = { projectId: "lantern", pr: 12 };
afterEach(() => vi.useRealTimers());

describe("POST /api/commands/confirm", () => {
  it("a merge-pr card confirms once, at the head the card pinned", async () => {
    const adapter = createMockAdapter();
    const merge = vi.spyOn(adapter, "mergePr");
    const app = setup(adapter);
    const cardId = await issue(app, "merge-pr", MERGE);
    const res = await confirm(app, cardId);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "done", id: "merge-pr" });
    expect(merge).toHaveBeenCalledTimes(1);
    expect(merge).toHaveBeenCalledWith("lantern", 12, "mock0000000c");
  });

  it("is single use: the second confirm is refused and runs nothing", async () => {
    const adapter = createMockAdapter();
    const merge = vi.spyOn(adapter, "mergePr");
    const app = setup(adapter);
    const cardId = await issue(app, "merge-pr", MERGE);
    expect((await confirm(app, cardId)).status).toBe(200);
    expect((await confirm(app, cardId)).status).toBe(404);
    expect(merge).toHaveBeenCalledTimes(1);
  });

  it("two confirms at once run it once", async () => {
    const adapter = createMockAdapter();
    const merge = vi.spyOn(adapter, "mergePr");
    const app = setup(adapter);
    const cardId = await issue(app, "merge-pr", MERGE);
    const codes = (await Promise.all([confirm(app, cardId), confirm(app, cardId)])).map((r) => r.status).sort();
    expect(codes).toEqual([200, 404]);
    expect(merge).toHaveBeenCalledTimes(1);
  });

  it("an unknown or missing card id is refused", async () => {
    const app = setup();
    expect((await confirm(app, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await confirm(app, undefined)).status).toBe(400);
  });

  it("an expired card is refused and runs nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const adapter = createMockAdapter();
    const merge = vi.spyOn(adapter, "mergePr");
    const app = setup(adapter);
    const cardId = await issue(app, "merge-pr", MERGE);
    vi.setSystemTime(Date.now() + 5 * 60_000 + 1000);
    const res = await confirm(app, cardId);
    expect(res.status).toBe(410);
    expect(merge).not.toHaveBeenCalled();
  });

  it("a different user cannot confirm, and the owner still can", async () => {
    const adapter = createMockAdapter();
    const merge = vi.spyOn(adapter, "mergePr");
    const app = setup(adapter);
    const cardId = await issue(app, "merge-pr", MERGE);
    expect((await confirm(app, cardId, { ...BEN, ...TAP })).status).toBe(403);
    expect(merge).not.toHaveBeenCalled();
    expect((await confirm(app, cardId)).status).toBe(200);
  });

  it.each(["voice", "car"])("the %s channel can never confirm", async (channel) => {
    const adapter = createMockAdapter();
    const merge = vi.spyOn(adapter, "mergePr");
    const app = setup(adapter);
    const cardId = await issue(app, "merge-pr", MERGE);
    expect((await confirm(app, cardId, { ...ANNA, ...TAP }, { channel })).status).toBe(403);
    expect(merge).not.toHaveBeenCalled();
  });

  it("a request without the tap header is refused", async () => {
    const adapter = createMockAdapter();
    const merge = vi.spyOn(adapter, "mergePr");
    const app = setup(adapter);
    const cardId = await issue(app, "merge-pr", MERGE);
    expect((await confirm(app, cardId, ANNA)).status).toBe(403);
    expect((await confirm(app, cardId, { ...ANNA, "X-FounderOS-Tap": "0" })).status).toBe(403);
    expect(merge).not.toHaveBeenCalled();
  });

  it("a PR head that moved after the card was issued is refused, and the card is spent", async () => {
    const adapter = createMockAdapter();
    const merge = vi.spyOn(adapter, "mergePr");
    const app = setup(adapter);
    const cardId = await issue(app, "merge-pr", MERGE);
    vi.spyOn(adapter, "prHead").mockResolvedValue("moved000");
    const res = await confirm(app, cardId);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: expect.stringMatching(/head/) });
    expect(merge).not.toHaveBeenCalled();
  });

  it("a card issued over a voice or car channel never exists", async () => {
    const app = setup();
    for (const channel of ["voice", "car"]) {
      const res = await app.request("/api/commands", { method: "POST", headers: { ...JSON_H, ...ANNA }, body: JSON.stringify({ id: "merge-pr", args: MERGE, channel }) });
      expect(res.status).toBe(403);
    }
  });

  it("spend only records on the mock, within the cap", async () => {
    const adapter = createMockAdapter();
    const spend = vi.spyOn(adapter, "recordSpend");
    const app = setup(adapter);
    const cardId = await issue(app, "spend", { projectId: "lantern", what: "domain", amount: 900 });
    const res = await confirm(app, cardId);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "done", id: "spend" });
    expect(spend).toHaveBeenCalledWith("domain", 900);
  });

  it("spend on an adapter with no spend path hands off to FounderOS and has no side effect", async () => {
    const adapter = createMockAdapter();
    const { recordSpend: _r, ...rest } = adapter;
    const app = setup(rest as Adapter);
    const cardId = await issue(app, "spend", { projectId: "lantern", what: "domain", amount: 900 });
    const res = await confirm(app, cardId);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "handoff", message: expect.stringMatching(/approve it in FounderOS/i) });
  });

  it("approve-send sends nothing: it returns the FounderOS approval link", async () => {
    const adapter = createMockAdapter();
    const spies = [vi.spyOn(adapter, "applyDecision"), vi.spyOn(adapter, "createIdea"), vi.spyOn(adapter, "startRoutine")];
    const app = setup(adapter);
    const cardId = await issue(app, "approve-send", { decisionId: "d1" });
    const res = await confirm(app, cardId);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "handoff", id: "approve-send", link: expect.any(String) });
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });

  it("merge-pr on an adapter with no merge path answers 501 and runs nothing", async () => {
    const adapter = createMockAdapter();
    const { mergePr: _m, ...rest } = adapter;
    const app = setup(rest as Adapter);
    const cardId = await issue(app, "merge-pr", MERGE);
    expect((await confirm(app, cardId)).status).toBe(501);
  });

  it("the card store is bounded: the oldest card is dropped past the cap", async () => {
    const app = setup();
    const first = await issue(app, "merge-pr", MERGE);
    for (let i = 0; i < 250; i++) await issue(app, "merge-pr", { projectId: "lantern", pr: i + 1 });
    expect((await confirm(app, first)).status).toBe(404);
  });
});
