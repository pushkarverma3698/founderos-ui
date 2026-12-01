import type { MiddlewareHandler } from "hono";

/**
 * Writes must say `content-type: application/json`. A cross-site HTML form can only send form or text bodies, and
 * a cross-site fetch with a JSON content type needs a CORS preflight the BFF never answers. So a page the founder
 * happens to open cannot file a card or start a routine through his tailnet session.
 */
export const jsonOnlyWrites: MiddlewareHandler = async (c, next) => {
  if (c.req.method === "GET" || c.req.method === "HEAD" || c.req.method === "OPTIONS") return next();
  const type = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") return c.json({ error: "writes must be application/json" }, 415);
  await next();
};
