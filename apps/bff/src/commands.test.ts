import { describe, expect, it, vi } from "vitest";
import { ChannelSchema, CommandListSchema, COMMANDS, CommandResultSchema, TapCardSchema, type Channel, type CommandId } from "@founderos/contract";
import { createMockAdapter } from "./adapters/mock.js";
import type { Adapter } from "./adapters/types.js";
import { createApp } from "./app.js";
import { createDecisionService } from "./decisions.js";

const post = (app: ReturnType<typeof createApp>, body: unknown) =>
  app.request("/api/commands", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

function setup(adapter: Adapter = createMockAdapter()) {
  return createApp(adapter, createDecisionService(adapter, { holdMs: 60_000 }));
}
const ok = async (res: Response) => {
  expect(res.status).toBe(200);
  const r = CommandResultSchema.parse(await res.json());
  expect(r.status).toBe("ok");
  return r.status === "ok" ? (r.data as Record<string, unknown>) : {};
};

describe("POST /api/commands, tier 0-1", () => {
  it("waiting returns the waiting list (the Siri / curl call)", async () => {
    const data = await ok(await post(setup(), { id: "waiting" }));
    expect((data.decisions as unknown[]).length).toBeGreaterThan(10);
    expect(String(data.text)).toMatch(/waiting/);
  });

  it("brief and status read", async () => {
    const app = setup();
    expect(((await ok(await post(app, { id: "brief" }))).projects as unknown[]).length).toBeGreaterThan(0);
    const s = await ok(await post(app, { id: "status" }));
    expect(typeof s.text).toBe("string");
    expect((s.projects as unknown[]).length).toBeGreaterThan(3);
  });

  it("take-default, later and answer hold a decision like the old routes do", async () => {
    const app = setup();
    const { decisions } = (await ok(await post(app, { id: "waiting" }))) as { decisions: { id: string; default: string }[] };
    const [a, b, c] = decisions.filter((d) => d.default && !/^none/i.test(d.default));
    const r1 = await ok(await post(app, { id: "take-default", args: { decisionId: a?.id } }));
    expect(r1).toMatchObject({ id: a?.id, action: "default", state: "held" });
    expect(await ok(await post(app, { id: "later", args: { decisionId: b?.id } }))).toMatchObject({ action: "later", state: "held" });
    expect(await ok(await post(app, { id: "answer", args: { decisionId: c?.id, text: "go" } }))).toMatchObject({ action: "answer" });
    // a second action on the same decision is refused, exactly as the old route does
    expect((await post(app, { id: "later", args: { decisionId: a?.id } })).status).toBe(409);
    expect((await post(app, { id: "take-default", args: { decisionId: "nope" } })).status).toBe(404);
  });

  it("park, file-idea, build-now and rerun-ci run on the mock adapter", async () => {
    const app = setup();
    expect(await ok(await post(app, { id: "park", args: { projectId: "lantern", taskId: "T-5" } }))).toMatchObject({ state: "parked" });
    const projects = ((await ok(await post(app, { id: "status" }))).projects as { id: string }[]).map((p) => p.id);
    const p = projects[0] as string;
    expect(await ok(await post(app, { id: "build-now", args: { projectId: p } }))).toMatchObject({ state: "started" });
    expect(await ok(await post(app, { id: "rerun-ci", args: { projectId: p } }))).toMatchObject({ projectId: p, state: "started" });
    const filed = await post(app, { id: "file-idea", args: { text: "add a dark mode", projectId: p } });
    expect(filed.status).toBe(201);
    expect((await post(app, { id: "build-now", args: { projectId: "ghost" } })).status).toBe(400);
  });

  it("rejects bad requests", async () => {
    const app = setup();
    expect((await post(app, { id: "take-default" })).status).toBe(400); // no decisionId
    expect((await post(app, { id: "nope" })).status).toBe(400);
    expect((await post(app, { id: "waiting", text: "waiting" })).status).toBe(400);
    expect((await post(app, {})).status).toBe(400);
    expect((await app.request("/api/commands", { method: "POST", headers: { "content-type": "application/json" }, body: "{" })).status).toBe(400);
  });

  it("a read-only adapter answers 501 for park and rerun-ci", async () => {
    const bare: Adapter = { ...createMockAdapter(), parkTask: undefined, rerunCi: undefined };
    const app = setup(bare);
    expect((await post(app, { id: "park", args: { projectId: "x", taskId: "T-1" } })).status).toBe(501);
    expect((await post(app, { id: "rerun-ci", args: { projectId: "x" } })).status).toBe(501);
  });
});

const TAP_ARGS: Record<string, Record<string, unknown>> = {
  "approve-send": { decisionId: "d1" },
  "merge-pr": { projectId: "lantern", pr: 12 },
  spend: { projectId: "lantern", what: "domain", amount: 900 },
};
const tapIds = (Object.keys(COMMANDS) as CommandId[]).filter((id) => COMMANDS[id].tier >= 2);

describe("tier 2-3", () => {
  it.each(tapIds)("%s returns needs_tap with a card and runs nothing", async (id) => {
    const adapter = createMockAdapter();
    const spies = [vi.spyOn(adapter, "applyDecision"), vi.spyOn(adapter, "createIdea"), vi.spyOn(adapter, "startRoutine")];
    const res = await post(setup(adapter), { id, args: TAP_ARGS[id], channel: "button" });
    const r = CommandResultSchema.parse(await res.json());
    expect(r.status).toBe("needs_tap");
    if (r.status === "needs_tap") expect(TapCardSchema.parse(r.card).tier).toBe(COMMANDS[id].tier);
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });

  it.each(["voice", "car"] as Channel[])("the %s channel can never run a tier 2-3 command", async (channel) => {
    const adapter = createMockAdapter();
    const head = vi.spyOn(adapter, "prHead");
    for (const id of tapIds) {
      const res = await post(setup(adapter), { id, args: TAP_ARGS[id], channel });
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: expect.stringMatching(/buttons only/) });
    }
    expect(head).not.toHaveBeenCalled();
  });

  it("voice and car cannot act on a gated decision (money, send, secret): buttons only, nothing changes", async () => {
    const app = setup();
    const { decisions } = (await ok(await post(app, { id: "waiting" }))) as { decisions: { id: string; reason: string }[] };
    const gated = decisions.find((d) => d.reason !== "other");
    expect(gated).toBeDefined();
    for (const channel of ["voice", "car"] as Channel[])
      for (const [id, extra] of [["take-default", {}], ["later", {}], ["answer", { text: "yes" }]] as const) {
        const res = await post(app, { id, args: { decisionId: gated?.id, ...extra }, channel });
        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ error: expect.stringMatching(/buttons only/) });
      }
    const after = (await ok(await post(app, { id: "waiting" }))) as { decisions: { id: string }[] };
    expect(after.decisions.map((d) => d.id)).toContain(gated?.id);
  });

  it("every channel is known and voice or car appear on no tier 2-3 command", () => {
    for (const id of tapIds) for (const ch of ["voice", "car"]) expect(COMMANDS[id].channels).not.toContain(ch);
    expect(ChannelSchema.options).toEqual(expect.arrayContaining(["voice", "car", "button", "telegram"]));
  });

  it("a tier-3 card pins the PR head, the amount cap and an expiry", async () => {
    const app = setup();
    const merge = CommandResultSchema.parse(await (await post(app, { id: "merge-pr", args: TAP_ARGS["merge-pr"], channel: "button" })).json());
    const spend = CommandResultSchema.parse(await (await post(app, { id: "spend", args: TAP_ARGS.spend, channel: "palette" })).json());
    if (merge.status !== "needs_tap" || spend.status !== "needs_tap") throw new Error("expected cards");
    expect(merge.card.pins.headSha).toMatch(/^mock/);
    expect(Date.parse(merge.card.pins.expiresAt)).toBeGreaterThan(Date.now());
    expect(spend.card.pins.amountCap).toBe(900);
  });
});

describe("free text", () => {
  it("maps to a read command", async () => {
    const data = await ok(await post(setup(), { text: "What is waiting?", channel: "text" }));
    expect(data.decisions).toBeDefined();
  });

  it("maps to a held decision action when it names the decision", async () => {
    const app = setup();
    const { decisions } = (await ok(await post(app, { id: "waiting" }))) as { decisions: { id: string; default: string; reason: string }[] };
    const d = decisions.find((x) => x.reason === "other" && x.default && !/^none/i.test(x.default));
    expect(await ok(await post(app, { text: "take the default", args: { decisionId: d?.id }, channel: "voice" }))).toMatchObject({ action: "default" });
  });

  it("matches nothing, and nothing runs, for anything else", async () => {
    const adapter = createMockAdapter();
    const spies = [vi.spyOn(adapter, "applyDecision"), vi.spyOn(adapter, "createIdea"), vi.spyOn(adapter, "startRoutine")];
    const app = setup(adapter);
    for (const text of ["merge pr 12", "spend 900 on a domain", "approve the send", "delete everything", "what is the weather"]) {
      const r = CommandResultSchema.parse(await (await post(app, { text, channel: "text" })).json());
      expect(r.status).toBe("none");
    }
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });
});

describe("GET /api/commands", () => {
  it("lists the registry for the palette", async () => {
    const res = await setup().request("/api/commands");
    expect(res.status).toBe(200);
    const { commands } = CommandListSchema.parse(await res.json());
    expect(commands).toHaveLength(Object.keys(COMMANDS).length);
  });

  it("a decision with a money reason still takes the default from the button channel (desktop keys), not from voice", async () => {
    const app = setup();
    const { decisions } = (await ok(await post(app, { id: "waiting" }))) as { decisions: { id: string; reason: string; default: string }[] };
    const gated = decisions.find((d) => d.reason !== "other" && d.default && !/^none/i.test(d.default))!;
    expect((await post(app, { id: "take-default", channel: "voice", args: { decisionId: gated.id } })).status).toBe(403);
    expect((await post(app, { id: "take-default", channel: "button", args: { decisionId: gated.id } })).status).toBe(200);
  });
});
