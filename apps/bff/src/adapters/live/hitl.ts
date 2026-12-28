import { HitlPendingSchema, type ApprovalDecision, type ApprovalList, type ApprovalResult } from "@founderos/contract";
import type { LogOnce } from "./exec.js";

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type HitlOptions = { fetch?: Fetch; token?: string; baseUrl?: string };

/** FounderOS serves these on its loopback health server (src/gateway/hitl-http-routes.ts). */
export const DEFAULT_HITL_URL = "http://127.0.0.1:3001";
const empty = (note: string): ApprovalList => ({ approvals: [], note });

/**
 * Approvals through FounderOS's own HTTP routes. The BFF sends nothing itself: FounderOS claims the row, sends with its
 * idempotency key and writes the audit row. The token is read from the environment and never leaves this file.
 */
export function createHitl(logOnce: LogOnce, opts: HitlOptions = {}) {
  const doFetch: Fetch = opts.fetch ?? ((u, i) => fetch(u, i));
  const token = (opts.token ?? process.env.FOUNDEROS_UI_TOKEN ?? "").trim();
  const base = (opts.baseUrl ?? process.env.FOUNDEROS_HITL_URL ?? DEFAULT_HITL_URL).replace(/\/+$/, "");
  const headers = { authorization: `Bearer ${token}` };

  async function list(): Promise<ApprovalList> {
    if (!token) {
      logOnce("hitl:token", "approvals: FOUNDEROS_UI_TOKEN is not set, so no approvals are shown");
      return empty("Approvals are off: the FounderOS token is not set here.");
    }
    try {
      const res = await doFetch(`${base}/api/hitl/pending`, { headers });
      if (!res.ok) throw new Error(`status ${res.status}`);
      return { approvals: HitlPendingSchema.parse(await res.json()).pending };
    } catch (err) {
      // allow-failopen: a down or refusing FounderOS shows an empty list with the reason, never a crash
      logOnce("hitl:list", `approvals: could not read FounderOS pending list: ${String(err).slice(0, 200)}`);
      return empty("Could not reach FounderOS for approvals.");
    }
  }

  /** One POST. 409 means someone else tapped first and 404/410 mean it is gone: both are answers, not errors. */
  async function decide(id: string, decision: ApprovalDecision): Promise<ApprovalResult> {
    if (!token) throw new Error("FOUNDEROS_UI_TOKEN is not set");
    const res = await doFetch(`${base}/api/hitl/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    if (res.status === 409) return { status: "already_handled" };
    if (res.status === 404 || res.status === 410) return { status: "gone" };
    if (!res.ok) throw new Error(`FounderOS refused the approval (${res.status})`);
    return { status: decision === "approve" ? "approved" : "rejected" };
  }
  return { list, decide };
}
