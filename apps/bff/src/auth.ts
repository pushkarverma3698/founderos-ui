import type { MiddlewareHandler } from "hono";

/** Parse a comma list such as "alice@example.com, bob@example.com". Empty entries are dropped. */
export function parseLogins(list: string | undefined): string[] {
  return (list ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

/** 403 unless Tailscale Serve set Tailscale-User-Login to an allowed login. An empty list denies everyone. */
export function tailscaleAuth(allowed: string[]): MiddlewareHandler {
  const set = new Set(allowed.map((s) => s.toLowerCase()));
  return async (c, next) => {
    const login = c.req.header("Tailscale-User-Login")?.trim().toLowerCase();
    if (!login || !set.has(login)) return c.json({ error: "forbidden" }, 403);
    await next();
  };
}
