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
