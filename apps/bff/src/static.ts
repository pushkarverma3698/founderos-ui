import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import type { Hono } from "hono";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon",
  ".woff2": "font/woff2", ".map": "application/json", ".txt": "text/plain; charset=utf-8",
};

async function isFile(p: string): Promise<boolean> {
  try { return (await stat(p)).isFile(); } catch { return false; } // allow-failopen: missing file means fall through to SPA index
}

/** Serve `dir` as static files with an SPA fallback to index.html. Never answers /api. */
export function mountStatic(app: Hono, dir: string): void {
  const root = normalize(dir);
  app.get("*", async (c) => {
    const path = c.req.path;
    if (path === "/api" || path.startsWith("/api/")) return c.notFound();
    let decoded: string;
    try { decoded = decodeURIComponent(path); } catch { return c.notFound(); } // allow-failopen: a malformed %-escape names no file
    let file = normalize(join(root, decoded));
    if (file !== root && !file.startsWith(root + sep)) return c.notFound();
    if (!(await isFile(file))) {
      if (extname(path)) return c.notFound();
      file = join(root, "index.html");
      if (!(await isFile(file))) return c.notFound();
    }
    const cache = file.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache";
    return c.body(await readFile(file), 200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": cache });
  });
}
