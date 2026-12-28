import { z } from "zod";

/** One row of FounderOS GET /api/hitl/pending (src/gateway/hitl-http-routes.ts): an email draft or a job application waiting for his tap. */
export const ApprovalSchema = z.object({
  id: z.string().min(1),
  summary: z.string(),
  preview: z.string(),
  expires_at: z.string().datetime(),
});
export type Approval = z.infer<typeof ApprovalSchema>;

/** The body FounderOS sends for GET /api/hitl/pending. */
export const HitlPendingSchema = z.object({ pending: z.array(ApprovalSchema) });

/** GET /api/approvals. `note` says why the list is empty when it is not because nothing waits. */
export const ApprovalListSchema = z.object({ approvals: z.array(ApprovalSchema), note: z.string().optional() });
export type ApprovalList = z.infer<typeof ApprovalListSchema>;

export const ApprovalDecisionSchema = z.enum(["approve", "reject"]);
export type ApprovalDecision = z.infer<typeof ApprovalDecisionSchema>;
export const ApprovalBodySchema = z.object({ decision: ApprovalDecisionSchema });

/** `already_handled`: someone tapped it first (409). `gone`: unknown or expired (404, 410). Neither sent anything. */
export const ApprovalResultSchema = z.object({ status: z.enum(["approved", "rejected", "already_handled", "gone"]) });
export type ApprovalResult = z.infer<typeof ApprovalResultSchema>;
