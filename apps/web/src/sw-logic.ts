import type { PushPayload } from "@founderos/contract";

/** Parse a push body. A malformed one still shows a note that opens Decide, never a silent drop. */
export function parsePush(text: string | undefined): PushPayload {
  try {
    // Hand-checked, not zod: the worker is a small standalone bundle and the shape is four fields.
    const p: unknown = JSON.parse(text ?? "");
    const o = p as Record<string, unknown>;
    if (typeof o.title !== "string" || typeof o.body !== "string" || typeof o.url !== "string" || !Array.isArray(o.ids) || !o.ids.every((i) => typeof i === "string")) throw new Error("bad payload");
    return { title: o.title, body: o.body, url: o.url, ids: o.ids as string[] };
  } catch {
    // allow-failopen: a bad payload degrades to a generic notification that opens Decide
    return { title: "FounderOS", body: "Something needs you.", url: "/decide", ids: [] };
  }
}

/** The page to open: a relative path stays on this app, an https link (the PR) is used as is; anything else opens Decide. */
export function targetUrl(url: string, origin: string): string {
  if (url.startsWith("//")) return "/decide";
  if (url.startsWith("/")) return url;
  try {
    return new URL(url, origin).protocol === "https:" ? url : "/decide";
  } catch {
    // allow-failopen: an unparseable url opens Decide
    return "/decide";
  }
}

/** Reads the worker keeps a copy of, so the last state is readable offline. Never a write, never the live stream. */
export const CACHED_READS = ["api/brief", "api/decisions", "api/needs", "api/projects", "api/runs", "api/startups"] as const;

export type Kind = "api" | "page" | "asset" | "other";

/**
 * How a GET is cached. `scope` is the worker's own path ("/" or "/demo/"), so the demo caches under /demo/ only.
 * api: network first, last copy offline. page: the app shell, same. asset: hashed build files, cache first.
 */
export function kindOf(method: string, mode: string, pathname: string, scope: string): Kind | undefined {
  if (method !== "GET" || !pathname.startsWith(scope)) return undefined;
  const rel = pathname.slice(scope.length);
  if (rel.startsWith("api/")) return (CACHED_READS as readonly string[]).includes(rel) ? "api" : undefined;
  if (mode === "navigate") return "page";
  if (rel.startsWith("assets/")) return "asset";
  return rel === "sw.js" ? undefined : "other";
}

/** The hashed build files an index.html pulls in, as paths. */
export function assetsIn(html: string, scope: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const p = m[1] ?? "";
    if (p.startsWith(scope) && !p.startsWith("//")) out.add(p);
  }
  return [...out];
}
