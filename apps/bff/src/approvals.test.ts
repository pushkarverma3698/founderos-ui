import { describe, expect, it } from "vitest";
import { ApprovalListSchema } from "@founderos/contract";
import { createApp } from "./app.js";
import { createMockAdapter } from "./adapters/mock.js";
import { buildPending } from "./adapters/mock-approvals.js";
import { createHitl } from "./adapters/live/hitl.js";

const NOW = Date.parse("2026-12-28T12:00:00.000Z");
const json = { "content-type": "application/json" };
const post = (app: ReturnType<typeof createApp>, id: string, decision: string) =>
  app.request(`/api/approvals/${id}`, { method: "POST", headers: json, body: JSON.stringify({ decision }) });

describe("approvals in mock mode", () => {
  it("lists the pending approvals with summary and draft preview", async () => {
    const app = createApp(createMockAdapter({ now: () => NOW }));
    const res = await app.request("/api/approvals");
    expect(res.status).toBe(200);
    const { approvals } = ApprovalListSchema.parse(await res.json());
    expect(approvals).toEqual(buildPending(NOW));
    expect(approvals).toHaveLength(2);
    expect(approvals[0]?.summary).toMatch(/^Email to/);
    expect(approvals[1]?.summary).toMatch(/^Apply:/);
    expect(approvals.every((a) => a.preview.length > 0)).toBe(true);
  });

  it("approve and reject each take one row off the list; a second tap is already handled (409)", async () => {
    const app = createApp(createMockAdapter({ now: () => NOW }));
    const [a, b] = buildPending(NOW);
    const ok = await post(app, a!.id, "approve");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ status: "approved" });
    const again = await post(app, a!.id, "reject");
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ status: "already_handled" });
    expect(await (await post(app, b!.id, "reject")).json()).toEqual({ status: "rejected" });
    expect(ApprovalListSchema.parse(await (await app.request("/api/approvals")).json()).approvals).toEqual([]);
  });

  it("rejects a body that is not approve or reject", async () => {
    const app = createApp(createMockAdapter({ now: () => NOW }));
    expect((await post(app, buildPending(NOW)[0]!.id, "send")).status).toBe(400);
  });
});

type Call = { url: string; method: string; auth: string | null; body: string | null };
function fake(status: number, body: unknown = {}) {
  const calls: Call[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", auth: new Headers(init?.headers).get("authorization"), body: (init?.body as string | undefined) ?? null });
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, fetch };
}
const ID = "7c1b2f3e-0a54-4d8e-9a10-3f5d6e7a8b01";

describe("approvals against FounderOS", () => {
  it("reads GET /api/hitl/pending with the bearer token", async () => {
    const f = fake(200, { pending: buildPending(NOW) });
    const out = await createHitl(() => {}, { fetch: f.fetch, token: "t".repeat(32), baseUrl: "http://h:1/" }).list();
    expect(out.approvals).toHaveLength(2);
    expect(f.calls).toEqual([{ url: "http://h:1/api/hitl/pending", method: "GET", auth: `Bearer ${"t".repeat(32)}`, body: null }]);
  });

  it("approve and reject each make exactly one POST /api/hitl/<id>", async () => {
    for (const decision of ["approve", "reject"] as const) {
      const f = fake(200, { status: "x" });
      const out = await createHitl(() => {}, { fetch: f.fetch, token: "t".repeat(32), baseUrl: "http://h:1" }).decide(ID, decision);
      expect(out).toEqual({ status: decision === "approve" ? "approved" : "rejected" });
      expect(f.calls).toHaveLength(1);
      expect(f.calls[0]).toMatchObject({ url: `http://h:1/api/hitl/${ID}`, method: "POST", body: JSON.stringify({ decision }) });
    }
  });

  it("a 409 is already handled and nothing else is sent; 404 and 410 are gone", async () => {
    const f = fake(409, { status: "approved" });
    expect(await createHitl(() => {}, { fetch: f.fetch, token: "t".repeat(32) }).decide(ID, "approve")).toEqual({ status: "already_handled" });
    expect(f.calls).toHaveLength(1);
    for (const s of [404, 410]) expect(await createHitl(() => {}, { fetch: fake(s).fetch, token: "t".repeat(32) }).decide(ID, "reject")).toEqual({ status: "gone" });
  });

  it("an unexpected status is an error, not a success", async () => {
    await expect(createHitl(() => {}, { fetch: fake(500).fetch, token: "t".repeat(32) }).decide(ID, "approve")).rejects.toThrow(/500/);
  });

  it("with the token unset: no approvals, one log line, no request, no crash", async () => {
    const f = fake(200);
    const logs: string[] = [];
    const seen = new Set<string>();
    const logOnce = (k: string, m: string) => { if (!seen.has(k)) { seen.add(k); logs.push(m); } };
    const hitl = createHitl(logOnce, { fetch: f.fetch, token: "" });
    expect((await hitl.list()).approvals).toEqual([]);
    expect((await hitl.list()).approvals).toEqual([]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatch(/FOUNDEROS_UI_TOKEN/);
    expect(f.calls).toHaveLength(0);
    await expect(hitl.decide(ID, "approve")).rejects.toThrow();
    expect(f.calls).toHaveLength(0);
  });

  it("a down FounderOS is an empty list with a note", async () => {
    const hitl = createHitl(() => {}, { fetch: async () => { throw new Error("ECONNREFUSED"); }, token: "t".repeat(32) });
    const out = await hitl.list();
    expect(out.approvals).toEqual([]);
    expect(out.note).toMatch(/Could not reach/);
  });
});
