import type { GithubLimit } from "../types.js";
import type { Exec } from "./exec.js";

/** GitHub said no because the token's quota is spent (or a secondary limit). Nothing cached to fall back on. */
export class GithubLimitError extends Error {}

export type { GithubLimit };

type Entry = { body: unknown; etag?: string; at: number };
type Response = { status: number | null; headers: Map<string, string>; body: string };

const FALLBACK_BACKOFF_MS = 60_000;
const RATE_CHECK_MS = 30_000;
const LOG_WINDOW_MS = 5 * 60_000;
const MAX_ENTRIES = 500; // paths are repos x endpoints, plus a check-runs key per promotion head; the oldest go first

/** `gh api -i` puts the status line and headers before the body. Output with no status line (a test fake) is all body. */
export function parseInclude(out: string): Response {
  if (!out.startsWith("HTTP/")) return { status: null, headers: new Map(), body: out };
  const m = /\r?\n\r?\n/.exec(out);
  const head = m ? out.slice(0, m.index) : out;
  const body = m ? out.slice(m.index + m[0].length) : "";
  const [statusLine = "", ...lines] = head.split(/\r?\n/);
  const headers = new Map<string, string>();
  for (const l of lines) {
    const i = l.indexOf(":");
    if (i > 0) headers.set(l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim());
  }
  return { status: Number(statusLine.split(" ")[1]) || null, headers, body };
}

const errText = (err: unknown): string => `${String((err as { stderr?: unknown }).stderr ?? "")} ${String(err)}`;

/** A 403/429 with no quota left, or GitHub's own words for a primary or secondary rate limit. */
function isLimited(res: Response, err: unknown): boolean {
  if (res.headers.get("x-ratelimit-remaining") === "0" && (res.status === 403 || res.status === 429)) return true;
  if (res.status === 429) return true;
  return /rate limit/i.test(`${res.body} ${errText(err)}`);
}

/** When GitHub says the limit lifts: x-ratelimit-reset (epoch seconds) or retry-after (seconds). */
function resetOf(res: Response, now: number): number | null {
  const reset = Number(res.headers.get("x-ratelimit-reset"));
  if (reset > 0) return reset * 1000;
  const after = Number(res.headers.get("retry-after"));
  return after > 0 ? now + after * 1000 : null;
}

/**
 * Every BFF read of GitHub goes through here, as `gh api <path> -i`.
 * - `get` caches each path for `ttlMs`, then asks again with If-None-Match: a 304 costs no quota.
 * - When GitHub answers with a rate limit, `get` serves the last body it has (stale) and stops asking until the reset.
 * - `live` never uses the cache and never serves stale: the merge path reads the head sha and CI through it.
 */
export function createGhClient(exec: Exec, opts: { now?: () => number; log?: (msg: string) => void } = {}) {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? console.log;
  const cache = new Map<string, Entry>();
  const inflight = new Map<string, Promise<unknown>>();
  let limit: { since: number; until: number; resetAt: number | null; dataFrom: number | null } | null = null;
  let lastRateCheck = 0;
  let win = { from: now(), requests: 0, counted: 0, notModified: 0 };

  /** One line every 5 min with what the BFF spent, so prod's call rate can be read from the journal. */
  function tally(kind: "counted" | "notModified" | "other"): void {
    const t = now();
    if (t - win.from >= LOG_WINDOW_MS) {
      if (win.requests > 0) log(`gh: ${win.requests} requests in ${Math.round((t - win.from) / 60_000)} min, ${win.counted} counted, ${win.notModified} not modified (free)`);
      win = { from: t, requests: 0, counted: 0, notModified: 0 };
    }
    win.requests++;
    if (kind === "counted") win.counted++;
    if (kind === "notModified") win.notModified++;
  }

  function hitLimit(res: Response): void {
    const t = now();
    const resetAt = resetOf(res, t);
    limit = { since: limit?.since ?? t, until: Math.max(resetAt ?? 0, t + FALLBACK_BACKOFF_MS), resetAt, dataFrom: limit?.dataFrom ?? null };
    log(`gh: rate limit reached, holding GitHub reads until ${new Date(limit.until).toISOString()}`);
  }

  function serveStale(path: string): unknown {
    const hit = cache.get(path);
    if (!hit) throw new GithubLimitError(`GitHub limit reached; no cached ${path}`);
    if (limit) limit.dataFrom = Math.min(limit.dataFrom ?? hit.at, hit.at);
    return hit.body;
  }

  async function fetchCached(path: string): Promise<unknown> {
    const hit = cache.get(path);
    const args = ["api", path, "-i", ...(hit?.etag ? ["-H", `If-None-Match: ${hit.etag}`] : [])];
    let out: string;
    try {
      out = await exec("gh", args);
    } catch (err) {
      const res = parseInclude(String((err as { stdout?: unknown }).stdout ?? ""));
      if ((res.status === 304 || /HTTP 304/.test(errText(err))) && hit) {
        tally("notModified");
        hit.at = now();
        limit = null;
        return hit.body;
      }
      tally("counted");
      if (isLimited(res, err)) {
        hitLimit(res);
        return serveStale(path);
      }
      throw err;
    }
    tally("counted");
    const res = parseInclude(out);
    const body: unknown = JSON.parse(res.body);
    const etag = res.headers.get("etag");
    cache.delete(path); // re-insert so Map order is oldest-written first
    cache.set(path, { body, at: now(), ...(etag ? { etag } : {}) });
    for (const key of cache.keys()) {
      if (cache.size <= MAX_ENTRIES) break;
      cache.delete(key);
    }
    limit = null;
    return body;
  }

  return {
    /** A read that may be up to `ttlMs` old, or older (stale) while GitHub's limit holds. Parallel asks for one path share a request. */
    async get(path: string, ttlMs: number): Promise<unknown> {
      const hit = cache.get(path);
      if (hit && now() - hit.at < ttlMs) return hit.body;
      if (limit && now() < limit.until) return serveStale(path);
      const running = inflight.get(path);
      if (running) return running;
      const p = fetchCached(path).finally(() => inflight.delete(path));
      inflight.set(path, p);
      return p;
    },
    /** A read straight from GitHub: no cache, no stale. A rate limit throws GithubLimitError. */
    async live(path: string): Promise<unknown> {
      let out: string;
      try {
        out = await exec("gh", ["api", path, "-i"]);
      } catch (err) {
        tally("counted");
        const res = parseInclude(String((err as { stdout?: unknown }).stdout ?? ""));
        if (isLimited(res, err)) {
          hitLimit(res);
          throw new GithubLimitError("GitHub limit reached");
        }
        throw err;
      }
      tally("counted");
      limit = null;
      return JSON.parse(parseInclude(out).body);
    },
    /** True when the error is GitHub's rate limit: from `live`, or from a `gh` write that failed on it. */
    isLimitError(err: unknown): boolean {
      return err instanceof GithubLimitError || /rate limit/i.test(errText(err));
    },
    /**
     * The limit state now. Also asks GitHub's own rate_limit endpoint (free: it costs no quota) at most every 30 s,
     * so a limit spent by another process on the same token shows before a BFF read hits it.
     */
    async limit(): Promise<GithubLimit | null> {
      const t = now();
      if (t - lastRateCheck >= RATE_CHECK_MS) {
        lastRateCheck = t;
        try {
          const body = JSON.parse(await exec("gh", ["api", "rate_limit"])) as { resources?: { core?: { remaining?: unknown; reset?: unknown } } };
          const core = body.resources?.core;
          if (core?.remaining === 0) {
            const resetAt = typeof core.reset === "number" ? core.reset * 1000 : null;
            limit = { since: limit?.since ?? t, until: Math.max(resetAt ?? 0, t + FALLBACK_BACKOFF_MS), resetAt, dataFrom: limit?.dataFrom ?? null };
          } else if (typeof core?.remaining === "number" && limit && t >= limit.until) limit = null;
        } catch {
          // allow-failopen: the free check is a hint; the BFF's own reads still notice the limit
        }
      }
      if (limit && t >= limit.until) limit = null; // past the reset: the next read finds out for real
      if (!limit) return null;
      const newest = [...cache.values()].reduce((m, e) => Math.max(m, e.at), 0);
      const dataFrom = limit.dataFrom ?? (newest || null);
      return { since: new Date(limit.since).toISOString(), resetAt: limit.resetAt ? new Date(limit.resetAt).toISOString() : null, dataFrom: dataFrom ? new Date(dataFrom).toISOString() : null };
    },
  };
}
export type GhClient = ReturnType<typeof createGhClient>;
