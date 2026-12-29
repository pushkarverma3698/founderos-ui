import { useCallback, useEffect, useState } from "react";
import { ApprovalListSchema, ApprovalResultSchema, type ApprovalDecision, type ApprovalList } from "@founderos/contract";
import { url } from "../../base.js";
import { resultText } from "./approvalsModel.js";

const REFRESH_MS = 30_000;

/** FounderOS approvals waiting for his tap. `said` is the outcome shown on a row after he taps it. */
export function useApprovals(): { list: ApprovalList | null; said: Record<string, string>; busy: string | null; error: string | null; act: (id: string, d: ApprovalDecision) => Promise<void> } {
  const [list, setList] = useState<ApprovalList | null>(null);
  const [said, setSaid] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await fetch(url("/api/approvals"));
      if (!res.ok) throw new Error(`approvals failed (${res.status})`);
      setList(ApprovalListSchema.parse(await res.json()));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);
  const act = useCallback(async (id: string, decision: ApprovalDecision) => {
    setBusy(id);
    setError(null);
    try {
      const res = await fetch(url(`/api/approvals/${encodeURIComponent(id)}`), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision }) });
      // 409 and 410 carry a status too: FounderOS did nothing, and the row says so.
      if (res.status !== 200 && res.status !== 409 && res.status !== 410) throw new Error(`approval failed (${res.status})`);
      const { status } = ApprovalResultSchema.parse(await res.json());
      setSaid((s) => ({ ...s, [id]: resultText(status, decision) }));
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }, [load]);
  return { list, said, busy, error, act };
}
