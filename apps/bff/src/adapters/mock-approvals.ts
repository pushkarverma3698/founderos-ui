import { HitlPendingSchema, type ApprovalDecision, type ApprovalList, type ApprovalResult } from "@founderos/contract";

/** A fixture shaped like FounderOS GET /api/hitl/pending. Invented people and companies. */
export function buildPending(now: number) {
  const at = (hours: number): string => new Date(now + hours * 3_600_000).toISOString();
  return HitlPendingSchema.parse({
    pending: [
      { id: "7c1b2f3e-0a54-4d8e-9a10-3f5d6e7a8b01", summary: "Email to Dana Example: intro call about the platform role", preview: "Hi Dana, I saw Tidewater Robotics is hiring a senior backend engineer. I have shipped queue-based systems for five years and would like a 20 minute call this week.", expires_at: at(20) },
      { id: "7c1b2f3e-0a54-4d8e-9a10-3f5d6e7a8b02", summary: "Apply: Senior Backend Engineer · Tidewater Robotics", preview: "Tailored CV: platform and queue work first. Cover letter: why harbour inspection, two lines on reliability. Apply link: tidewater.example.invalid/jobs/1", expires_at: at(40) },
    ],
  }).pending;
}

/** Mock approvals: decisions are kept in memory and `calls` records every POST so a test can count them. */
export function createMockApprovals(now: number) {
  const open = new Map(buildPending(now).map((a) => [a.id, a]));
  const done = new Set<string>();
  const calls: { id: string; decision: ApprovalDecision }[] = [];
  return {
    calls,
    async list(): Promise<ApprovalList> {
      return { approvals: [...open.values()] };
    },
    async decide(id: string, decision: ApprovalDecision): Promise<ApprovalResult> {
      if (done.has(id)) return { status: "already_handled" };
      if (!open.has(id)) return { status: "gone" };
      calls.push({ id, decision });
      open.delete(id);
      done.add(id);
      return { status: decision === "approve" ? "approved" : "rejected" };
    },
  };
}
