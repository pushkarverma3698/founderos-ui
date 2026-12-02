import { chipText } from "./orbState.js";

export type BffStatus = "checking" | "ok" | "down";

/** Wordmark, the "N need you" chip, the BFF status and the Home / Ask links. */
export function Header({ waiting, status, asking }: { waiting: number | null; status: BffStatus; asking: boolean }) {
  const brief = window.location.pathname === "/brief";
  return (
    <header className="topbar">
      <div className="topbar__brand">
        <span className="topbar__wordmark">FounderOS</span>
        <span className="topbar__status" data-status={status}>
          <i className="dot" />
          <span data-testid="bff-status">{status === "ok" ? "BFF ok" : status === "down" ? "BFF down" : "Checking BFF"}</span>
        </span>
      </div>
      <div className="topbar__end">
        {waiting !== null && (
          <span className="chip" data-testid="chip" data-clear={waiting === 0}>
            {chipText(waiting)}
          </span>
        )}
        <nav className="nav-mode" aria-label="Mode">
          <a href="/" aria-current={asking || brief ? undefined : "page"}>Home</a>
          <a href="/brief" data-testid="nav-brief" aria-current={brief ? "page" : undefined}>Brief</a>
          <a href="/ask" data-testid="nav-ask" aria-current={asking ? "page" : undefined}>Ask</a>
        </nav>
      </div>
    </header>
  );
}
