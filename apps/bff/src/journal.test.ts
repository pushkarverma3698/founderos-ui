import { describe, expect, it } from "vitest";
import { BriefSchema, DriveSummarySchema, type DriveSummary } from "@founderos/contract";
import { createApp } from "./app.js";
import { createMockAdapter } from "./adapters/mock.js";
import { createDecisionService } from "./decisions.js";

const make = () => {
  const adapter = createMockAdapter();
  return createApp(adapter, createDecisionService(adapter, { holdMs: 60_000 }));
};
type App = ReturnType<typeof make>;
const call = (app: App, path: string, body?: unknown) =>
  app.request(path, { method: body === undefined ? "GET" : "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const open = (app: App, id: string, ms = 60_000) =>
  call(app, "/api/trips", { id, startedAt: new Date(Date.now() - ms).toISOString() });
const summary = async (app: App, id: string): Promise<DriveSummary> => DriveSummarySchema.parse(await (await call(app, `/api/trips/${id}/summary`)).json());
const waiting = async (app: App) => ((await (await call(app, "/api/decisions")).json()) as { decisions: { id: string; status: string; default: string; reason: string }[] }).decisions.filter((d) => d.status === "waiting" && d.reason === "other" && d.default && !/^none/i.test(d.default));

describe("drive summary", () => {
  it("two commands during the trip are in its sentence, with the rest still waiting", async () => {
    const app = make();
    await open(app, "t1");
    const w = await waiting(app);
    expect((await call(app, "/api/commands", { id: "take-default", channel: "car", args: { decisionId: w[0]?.id } })).status).toBe(200);
    expect((await call(app, "/api/commands", { id: "park", channel: "voice", args: { projectId: "lantern", taskId: "T-1" } })).status).toBe(200);
    const text = (await summary(app, "t1")).text;
    expect(text).toMatch(/^This drive: 1 answered \(1 took the default\), 1 parked; \d+ still waiting\.$/);
  });

  it("a choice from the decision route that was undone is never counted", async () => {
    const app = make();
    await open(app, "t2");
    const w = await waiting(app);
    await call(app, `/api/decisions/${w[0]?.id}/default`, {});
    await call(app, `/api/decisions/${w[0]?.id}/undo`, {});
    expect((await summary(app, "t2")).text).toMatch(/^Nothing was decided on this drive\.$/);
    await call(app, `/api/decisions/${w[1]?.id}/default`, {});
    expect((await summary(app, "t2")).text).toMatch(/^This drive: 1 answered \(1 took the default\)/);
  });

  it("commands before the trip started are outside its window, and an unknown trip is 404", async () => {
    const app = make();
    const w = await waiting(app);
    await call(app, "/api/commands", { id: "take-default", channel: "button", args: { decisionId: w[0]?.id } });
    await new Promise((r) => setTimeout(r, 5));
    await call(app, "/api/trips", { id: "t3", startedAt: new Date().toISOString() });
    expect((await summary(app, "t3")).text).toBe("Nothing was decided on this drive.");
    expect((await call(app, "/api/trips/nope/summary")).status).toBe(404);
  });

  it("the web drive asks by start time", async () => {
    const app = make();
    const since = new Date(Date.now() - 1000).toISOString();
    await call(app, "/api/commands", { id: "build-now", channel: "voice", args: { projectId: "lantern" } });
    const out = DriveSummarySchema.parse(await (await call(app, `/api/drive/summary?since=${encodeURIComponent(since)}`)).json());
    expect(out.text).toMatch(/^This drive: 1 build started/);
    expect((await call(app, "/api/drive/summary?since=garbage")).status).toBe(400);
  });

  it("the next Brief carries the last finished drive's sentence as one line", async () => {
    const app = make();
    expect(BriefSchema.parse(await (await call(app, "/api/brief")).json()).drive).toBeUndefined();
    const start = new Date(Date.now() - 60_000).toISOString();
    await call(app, "/api/trips", { id: "t4", startedAt: start });
    await call(app, "/api/commands", { id: "park", channel: "car", args: { projectId: "lantern", taskId: "T-1" } });
    await call(app, "/api/trips", { id: "t4", startedAt: start, endedAt: new Date(Date.now() + 1000).toISOString() });
    const b = BriefSchema.parse(await (await call(app, "/api/brief")).json());
    expect(b.drive?.text).toMatch(/^This drive: 1 parked/);
  });
});
