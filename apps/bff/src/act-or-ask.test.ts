import { describe, expect, it } from "vitest";
import { NeedListSchema } from "@founderos/contract";
import { createApp } from "./app.js";
import { createMockAdapter } from "./adapters/mock.js";
import { InvalidInputError } from "./adapters/types.js";
import type { AskFn } from "./ask/types.js";

type Reply = { text: string; card?: { cardId: string; card: { summary: string; commandId: string } } };
const say = async (app: ReturnType<typeof createApp>, text: string, pending?: string) =>
  (await (await app.request("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, pending }) })).json()) as Reply;
const wants = (commandId: string, args: Record<string, unknown>): AskFn => async ({ waitingOn, text }) =>
  waitingOn && /^(yes|no)/i.test(text) ? { say: "ok", answer: text.toLowerCase().startsWith("yes") ? "yes" : "no" } : { say: "On it.", confirm: { commandId, args, summary: "x" } };

describe("Ask: reversible work runs at once, no card", () => {
  it("a merge to beta merges and says so in one line", async () => {
    const adapter = createMockAdapter();
    const merged: number[] = [];
    const real = adapter.mergePr!.bind(adapter);
    adapter.mergePr = async (p, pr, sha) => (merged.push(pr), real(p, pr, sha));
    const reply = await say(createApp(adapter), "merge the lantern PR");
    expect(reply.card).toBeUndefined();
    expect(reply.text).toBe("Merged PR 41 to beta on lantern.");
    expect(merged).toEqual([41]);
  });

  it("park and re-run CI run on the spot and report what was done", async () => {
    const park = await say(createApp(createMockAdapter(), undefined, { ask: wants("park", { projectId: "lantern", taskId: "T-4" }) }), "park T-4");
    expect(park).toEqual({ text: "Parked T-4 on lantern." });
    const ci = await say(createApp(createMockAdapter(), undefined, { ask: wants("rerun-ci", { projectId: "lantern" }) }), "rerun ci");
    expect(ci).toEqual({ text: "Re-ran CI on lantern." });
  });

  it("a reversible decision default is taken without asking", async () => {
    const reply = await say(createApp(createMockAdapter(), undefined, { ask: wants("take-default", { decisionId: "d-002" }) }), "take the default on the rename");
    expect(reply.card).toBeUndefined();
    expect(reply.text).toBe("Took the default on T-17: Keep the current name.");
  });

  it("a merge that fails is spoken, nothing else runs", async () => {
    const adapter = createMockAdapter();
    adapter.mergePr = async () => {
      throw new InvalidInputError("CI is not green yet on PR 41, so I did not merge it");
    };
    expect((await say(createApp(adapter), "merge it")).text).toBe("That didn't go through: CI is not green yet on PR 41, so I did not merge it.");
  });
});

describe("Ask: risky work still reads back and waits for yes", () => {
  it("a merge to main is a card; no drops it and a later yes merges nothing", async () => {
    const adapter = createMockAdapter();
    const merged: number[] = [];
    const real = adapter.mergePr!.bind(adapter);
    adapter.mergePr = async (p, pr, sha) => (merged.push(pr), real(p, pr, sha));
    const app = createApp(adapter);
    const first = await say(app, "promote lantern");
    expect(first.card?.card.commandId).toBe("merge-pr");
    expect(first.text).toMatch(/Merge PR 44 on lantern .*main.*Yes\?$/);
    expect((await say(app, "no", first.card!.cardId)).text).toContain("won't");
    expect((await say(app, "yes", first.card!.cardId)).text).not.toMatch(/Merged/);
    expect(merged).toEqual([]);
  });

  it("a merge to main runs once on yes", async () => {
    const app = createApp(createMockAdapter());
    const id = (await say(app, "promote lantern")).card!.cardId;
    expect((await say(app, "yes", id)).text).toMatch(/^Merged PR 44 on lantern/);
  });

  it("an unreadable PR base is treated as main: it asks", async () => {
    const adapter = createMockAdapter();
    delete adapter.prInfo;
    const reply = await say(createApp(adapter), "merge it");
    expect(reply.card?.card.commandId).toBe("merge-pr");
    expect(reply.text).toMatch(/Yes\?$/);
  });

  it("money and sends make a card", async () => {
    const spend = await say(createApp(createMockAdapter(), undefined, { ask: wants("spend", { projectId: "lantern", what: "domain", amount: 12 }) }), "buy it");
    expect(spend.card?.card.commandId).toBe("spend");
    expect(spend.text).toMatch(/Spend up to 12 on domain.*money.*Yes\?$/);
  });

  it("a decision about money is never settled by talk: it points to Decide", async () => {
    const reply = await say(createApp(createMockAdapter(), undefined, { ask: wants("take-default", { decisionId: "d-001" }) }), "take the default");
    expect(reply.card).toBeUndefined();
    expect(reply.text).toBe("That one waits for you because it spends money. Answer it in Decide.");
  });

  it("an unknown command id is refused, nothing runs", async () => {
    const reply = await say(createApp(createMockAdapter(), undefined, { ask: wants("rm-rf", {}) }), "x");
    expect(reply.card).toBeUndefined();
    expect(reply.text).toContain("couldn't");
  });
});

describe("Needs: only what needs him; the rest is one batch the assistant does", () => {
  it("splits reversible decisions with a default into auto, and counts only the rest", async () => {
    const list = NeedListSchema.parse(await (await createApp(createMockAdapter()).request("/api/needs")).json());
    const auto = list.auto.map((n) => n.id);
    expect(auto).toContain("d-002");
    expect(auto).not.toContain("d-001"); // money
    expect(auto).not.toContain("login-main");
    expect(list.needs.some((n) => n.id === "d-002")).toBe(false);
    expect(list.count).toBe(list.needs.filter((n) => !n.placeholder).length);
  });

  it("POST /api/needs/auto takes those defaults (held, undoable) and touches nothing else", async () => {
    const app = createApp(createMockAdapter());
    const before = NeedListSchema.parse(await (await app.request("/api/needs")).json());
    const res = await app.request("/api/needs/auto", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: [...before.auto.map((n) => n.id), "d-001"] }) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { done: string[]; skipped: string[] };
    expect(body.done.sort()).toEqual(before.auto.map((n) => n.id).sort());
    expect(body.skipped).toEqual(["d-001"]);
    const after = NeedListSchema.parse(await (await app.request("/api/needs")).json());
    expect(after.auto).toEqual([]);
    expect(after.needs.some((n) => n.id === "d-001")).toBe(true);
  });
});
