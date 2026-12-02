import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertMockAdapter, createDemoApp, createSessionStore, HOUR_MS } from "./demo.js";

const json = { "content-type": "application/json" };
const cookieOf = (res: Response): string => (res.headers.get("set-cookie") ?? "").split(";")[0] as string;
type D = { id: string; status: string };
const list = async (app: ReturnType<typeof createDemoApp>["app"], cookie?: string): Promise<{ res: Response; decisions: D[] }> => {
  const res = await app.request("/demo/api/decisions", { headers: cookie ? { cookie } : {} });
  return { res, decisions: ((await res.clone().json()) as { decisions: D[] }).decisions };
};

describe("demo startup check", () => {
  it("accepts only ADAPTER=mock", () => {
    expect(() => assertMockAdapter("mock")).not.toThrow();
    expect(() => assertMockAdapter("live")).toThrow(/must be "mock"/);
    expect(() => assertMockAdapter(undefined)).toThrow(/must be "mock"/);
    expect(() => assertMockAdapter("")).toThrow(/must be "mock"/);
  });
});

describe("demo per-visitor state", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps one visitor's action out of another's view", async () => {
    const { app, store } = createDemoApp();
    const a = await list(app);
    const cookieA = cookieOf(a.res);
    expect(cookieA).toMatch(/^fo_demo=[0-9a-f-]{36}$/);
    expect(a.res.headers.get("set-cookie")).toMatch(/HttpOnly/);
    const id = a.decisions.find((d) => d.status === "waiting")?.id as string;
    const act = await app.request(`/demo/api/decisions/${id}/later`, { method: "POST", headers: { ...json, cookie: cookieA }, body: "{}" });
    expect(act.status).toBe(200);
    expect((await list(app, cookieA)).decisions.find((d) => d.id === id)?.status).not.toBe("waiting");
    const b = await list(app);
    expect(cookieOf(b.res)).not.toBe(cookieA);
    expect(b.decisions.find((d) => d.id === id)?.status).toBe("waiting");
    store.stop();
  });

  it("does not reissue the cookie to a returning visitor", async () => {
    const { app, store } = createDemoApp();
    const cookie = cookieOf((await list(app)).res);
    expect((await list(app, cookie)).res.headers.get("set-cookie")).toBeNull();
    store.stop();
  });

  it("resets a visitor's state after an hour", async () => {
    const { app, store } = createDemoApp();
    const first = await list(app);
    const cookie = cookieOf(first.res);
    const id = first.decisions.find((d) => d.status === "waiting")?.id as string;
    await app.request(`/demo/api/decisions/${id}/later`, { method: "POST", headers: { ...json, cookie }, body: "{}" });
    vi.advanceTimersByTime(HOUR_MS - 1000);
    expect((await list(app, cookie)).decisions.find((d) => d.id === id)?.status).not.toBe("waiting");
    vi.advanceTimersByTime(2000);
    expect(store.size()).toBe(0); // the sweep dropped it
    const after = await list(app, cookie);
    expect(after.decisions.find((d) => d.id === id)?.status).toBe("waiting");
    expect(cookieOf(after.res)).not.toBe(cookie);
    store.stop();
  });

  it("caps live sessions", async () => {
    const store = createSessionStore({ max: 2 });
    const { app } = createDemoApp({ store });
    for (let i = 0; i < 5; i++) await list(app);
    expect(store.size()).toBe(2);
    store.stop();
  });
});

describe("demo static files and prefix", () => {
  it("serves the web build with or without the /demo prefix and never needs a cookie", async () => {
    const dir = mkdtempSync(join(tmpdir(), "demo-web-"));
    writeFileSync(join(dir, "index.html"), "<!doctype html><title>demo</title>");
    const { app, store } = createDemoApp({ webDist: dir });
    for (const p of ["/demo/", "/demo", "/", "/demo/decide"]) {
      const res = await app.request(p);
      expect(res.status).toBe(200);
      expect(res.headers.get("set-cookie")).toBeNull();
    }
    expect((await app.request("/demo/api/health")).status).toBe(200);
    expect((await app.request("/api/health")).status).toBe(200);
    store.stop();
  });
});
