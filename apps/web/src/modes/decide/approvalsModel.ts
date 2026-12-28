import type { ApprovalDecision, ApprovalResult } from "@founderos/contract";

/** What the row says after a tap. `already_handled` and `gone` mean FounderOS did nothing. */
export function resultText(status: ApprovalResult["status"], decision: ApprovalDecision): string {
  if (status === "already_handled") return "Already handled";
  if (status === "gone") return "Gone: it expired or was removed";
  return decision === "approve" ? "Approved" : "Rejected";
}

/** "Expires in 3 h" for the row; under an hour is said in minutes. */
export function expiresIn(iso: string, now: number): string {
  const ms = Date.parse(iso) - now;
  if (!(ms > 0)) return "Expired";
  const min = Math.round(ms / 60_000);
  return min < 60 ? `Expires in ${min} min` : `Expires in ${Math.round(min / 60)} h`;
}
