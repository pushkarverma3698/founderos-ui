/** Reads the JSON `claude -p` prints on stdout when it exits non-zero, to tell a refused login from a plain crash. */
export type Refusal = { status: number; reason: string };

export const LOGIN_SAY = "My Claude login needs attention; I've sent you the details.";
export const NOTIFY_EVERY_MS = 60 * 60 * 1000;

export function parseRefusal(stdout: unknown): Refusal | null {
  if (typeof stdout !== "string" || !stdout.trim()) return null;
  let j: unknown;
  try {
    j = JSON.parse(stdout);
  } catch {
    // allow-failopen: stdout that is not JSON is just a crash; the caller gives the generic apology
    return null;
  }
  const o = j as { is_error?: unknown; api_error_status?: unknown; result?: unknown };
  if (o?.is_error !== true || typeof o.result !== "string") return null;
  const status = typeof o.api_error_status === "number" ? o.api_error_status : 0;
  const billing = /subscription|payment|billing|log ?in/i.test(o.result);
  if (status !== 401 && status !== 403 && !billing) return null;
  return { status, reason: o.result.replace(/\s+/g, " ").trim().slice(0, 300) };
}
