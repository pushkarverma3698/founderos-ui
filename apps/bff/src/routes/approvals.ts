import { Hono } from "hono";
import { ApprovalBodySchema, ApprovalListSchema, ApprovalResultSchema } from "@founderos/contract";
import type { Deps } from "./deps.js";

/** FounderOS approvals. The BFF only relays the tap: FounderOS sends, checks idempotency and writes the audit row. */
export function approvalRoutes({ adapter }: Deps): Hono {
  const r = new Hono();
  r.get("/api/approvals", async (c) => {
    if (!adapter.listApprovals) return c.json({ error: "this adapter has no approvals" }, 501);
    return c.json(ApprovalListSchema.parse(await adapter.listApprovals()));
  });
  r.post("/api/approvals/:id", async (c) => {
    if (!adapter.decideApproval) return c.json({ error: "this adapter has no approvals" }, 501);
    const body = ApprovalBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'body must be {"decision":"approve"|"reject"}' }, 400);
    try {
      const result = ApprovalResultSchema.parse(await adapter.decideApproval(c.req.param("id"), body.data.decision));
      return c.json(result, result.status === "already_handled" ? 409 : result.status === "gone" ? 410 : 200);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 502);
    }
  });
  return r;
}
