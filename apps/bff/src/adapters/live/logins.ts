import type { Decision } from "@founderos/contract";
import type { LogOnce } from "./exec.js";
import type { ReadText } from "./routines.js";

/**
 * Input format (the agent-setup token-expiry check is not built yet, so this is what the reader expects):
 * a JSON array at LOGIN_EXPIRY_FILE, one entry per account login:
 *   [{ "account": "main", "expiresAt": "2026-12-05T06:00:00Z", "renew": "claude /login" }]
 * `renew` is optional. An entry leaves the list when it is renewed (a later expiresAt) or removed.
 */
export const LOGIN_EXPIRY_FILE = process.env.LOGIN_EXPIRY_FILE ?? "/var/lib/agent-setup/login-expiry.json";
export const WARN_MS = 7 * 24 * 60 * 60_000;
const ACCOUNT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;

export function expiringLogins(text: string, now: number): Decision[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    // allow-failopen: a half-written file shows no login items until the next read
    return [];
  }
  const out: Decision[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (typeof item !== "object" || item === null) continue;
    const { account, expiresAt, renew } = item as Record<string, unknown>;
    const end = typeof expiresAt === "string" ? Date.parse(expiresAt) : NaN;
    if (typeof account !== "string" || !ACCOUNT_RE.test(account) || Number.isNaN(end) || end - now > WARN_MS) continue;
    const cmd = typeof renew === "string" && renew.trim() ? renew.trim().slice(0, 120) : "/login";
    const left = end - now;
    const days = Math.floor(left / 86_400_000);
    const when = left <= 0 ? "has expired" : days >= 1 ? `expires in ${days} day${days === 1 ? "" : "s"}` : "expires within a day";
    out.push({
      id: `login-${account}`,
      projectId: "agents",
      taskId: `${account} login`,
      title: `${account} login ${when}`,
      question: `The ${account} Claude login ${when}.`,
      default: `Renew it: run ${cmd} for the ${account} account`,
      reason: "other",
      reversible: true,
      askedAt: new Date(end - WARN_MS).toISOString(),
      status: "waiting",
      kind: "login",
    });
  }
  return out.sort((a, b) => a.askedAt.localeCompare(b.askedAt));
}

/** Reads the expiry file. A missing file means the source is not wired: no items, no log. Other read errors log once. */
export function createLogins(readText: ReadText, logOnce: LogOnce, file: string = LOGIN_EXPIRY_FILE) {
  return {
    async expiring(now: number): Promise<Decision[]> {
      try {
        return expiringLogins(await readText(file), now);
      } catch (err) {
        // A missing file is a normal "unknown" state: no items, no log line.
        if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return [];
        // allow-failopen: an unreadable source shows no login items; logged once
        logOnce("logins", `login expiry ${file}: ${String(err)}`);
        return [];
      }
    },
  };
}
