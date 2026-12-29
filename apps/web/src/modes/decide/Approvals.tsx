import type { Approval } from "@founderos/contract";
import { expiresIn } from "./approvalsModel.js";
import { useApprovals } from "./useApprovals.js";

/** Email drafts and job applications FounderOS holds for his tap. The app only relays the tap: FounderOS sends and keeps the audit row. */
export function Approvals() {
  const { list, said, busy, error, act } = useApprovals();
  const rows: Approval[] = list?.approvals ?? [];
  const done = Object.keys(said).filter((id) => !rows.some((r) => r.id === id));
  if (!list && !error) return null;
  if (rows.length === 0 && done.length === 0 && !error && !list?.note) return null;
  const now = Date.now();
  return (
    <section className="appr" data-testid="approvals" aria-label="Approvals">
      <h2 className="appr__title">Approvals{rows.length > 0 ? ` · ${rows.length}` : ""}</h2>
      {rows.length === 0 && list?.note && <p className="appr__note" data-testid="approvals-note">{list.note}</p>}
      {error && <p className="appr__note decide__error" role="alert">{error}</p>}
      <ul className="appr__rows">
        {rows.map((a) => (
          <li className="appr__row" data-testid="approval" key={a.id}>
            <p className="appr__summary" data-testid="approval-summary">{a.summary}</p>
            <p className="appr__preview" data-testid="approval-preview">{a.preview}</p>
            <p className="appr__note">{expiresIn(a.expires_at, now)}</p>
            {said[a.id] ? (
              <p className="appr__said" data-testid="approval-said" role="status">{said[a.id]}</p>
            ) : (
              <div className="appr__buttons">
                <button type="button" data-testid="approve" disabled={busy === a.id} onClick={() => void act(a.id, "approve")}>Approve</button>
                <button type="button" data-testid="reject" disabled={busy === a.id} onClick={() => void act(a.id, "reject")}>Reject</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {done.map((id) => <p className="appr__said" data-testid="approval-said" role="status" key={id}>{said[id]}</p>)}
    </section>
  );
}
