import { Hono } from "hono";
import { createMockAdapter } from "./adapters/mock.js";
import { createApp } from "./app.js";
import { mountStatic } from "./static.js";

export const HOUR_MS = 60 * 60_000;
const COOKIE = "fo_demo";
const ID_RE = /^[0-9a-f-]{36}$/;

/** The demo BFF serves invented data only. Anything but ADAPTER=mock (including unset) is refused at startup. */
export function assertMockAdapter(name: string | undefined): void {
  if (name !== "mock") throw new Error(`demo BFF refuses to start: ADAPTER must be "mock", got ${name === undefined ? "nothing" : `"${name}"`}`);
}

type Session = { app: Hono; createdAt: number };

export type SessionStore = {
  /** The visitor's app for this id, or a fresh one when the id is unknown or older than an hour. */
  get(id: string | undefined): { id: string; app: Hono; fresh: boolean };
  size(): number;
  stop(): void;
};

/** Per-visitor state in memory. A session lives one hour from creation, then the next visit starts clean. */
export function createSessionStore(opts: { make?: () => Hono; ttlMs?: number; max?: number; now?: () => number } = {}): SessionStore {
  const make = opts.make ?? (() => createApp(createMockAdapter({ todos: true })));
  const ttl = opts.ttlMs ?? HOUR_MS;
  const max = opts.max ?? 200;
  const now = opts.now ?? Date.now;
  const sessions = new Map<string, Session>();
  const sweep = (): void => {
    for (const [id, s] of sessions) if (now() - s.createdAt >= ttl) sessions.delete(id);
  };
  const timer = setInterval(sweep, Math.min(ttl, 5 * 60_000));
  timer.unref();
  return {
    get(id) {
      sweep();
      const hit = id && ID_RE.test(id) ? sessions.get(id) : undefined;
      if (hit) return { id: id as string, app: hit.app, fresh: false };
      while (sessions.size >= max) sessions.delete(sessions.keys().next().value as string); // oldest first
      const fresh = crypto.randomUUID();
      const s = { app: make(), createdAt: now() };
      sessions.set(fresh, s);
      return { id: fresh, app: s.app, fresh: true };
    },
    size: () => sessions.size,
    stop: () => clearInterval(timer),
  };
}

function cookieOf(header: string | undefined): string | undefined {
  return header?.split(";").map((p) => p.trim()).find((p) => p.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
}

/** Static files for everyone; /api per visitor. A /demo prefix is dropped, so it works behind a Serve path that strips it or not. No logging, no analytics. */
export function createDemoApp(opts: { webDist?: string; store?: SessionStore } = {}): { app: Hono; store: SessionStore } {
  const store = opts.store ?? createSessionStore();
  const files = new Hono();
  if (opts.webDist) mountStatic(files, opts.webDist);
  const app = new Hono();
  app.all("*", async (c) => {
    const u = new URL(c.req.url);
    const path = u.pathname === "/demo" || u.pathname.startsWith("/demo/") ? u.pathname.slice(5) || "/" : u.pathname;
    const target = path + u.search;
    const init = { method: c.req.method, headers: c.req.raw.headers, signal: c.req.raw.signal };
    if (path !== "/api" && !path.startsWith("/api/")) return files.request(target, init);
    const body = c.req.method === "GET" || c.req.method === "HEAD" ? undefined : await c.req.arrayBuffer();
    const s = store.get(cookieOf(c.req.header("cookie")));
    const res = await s.app.request(target, { ...init, body });
    if (s.fresh) res.headers.append("set-cookie", `${COOKIE}=${s.id}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=3600`);
    return res;
  });
  return { app, store };
}
