import type { Need } from "@founderos/contract";

/** Needs that are not a decision card: PRs to review, plus the "not connected" placeholder. Each shows why, the default and its one action. */
export function NeedsRows({ needs }: { needs: readonly Need[] }) {
  const rows = needs.filter((n) => !n.action.decisionId);
  if (rows.length === 0) return null;
  return (
    <ul className="decide__needs" data-testid="needs-list">
      {rows.map((n) => (
        <li key={n.id} data-testid="need-row" data-source={n.source}>
          <strong>{n.what}</strong>
          <span>{n.why}</span>
          <span>If you do nothing: {n.default}</span>
          {n.action.url ? <a href={n.action.url} target="_blank" rel="noreferrer">{n.action.label}</a> : <em>{n.action.label}</em>}
        </li>
      ))}
    </ul>
  );
}
