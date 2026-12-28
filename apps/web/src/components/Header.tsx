import { url } from "../base.js";
import { chipText } from "./orbState.js";

export type BffStatus = "checking" | "ok" | "down";

const MODES = [
  { href: "/", label: "Home", testid: undefined },
  { href: "/decide", label: "Decide", testid: "nav-decide" },
  { href: "/brief", label: "Brief", testid: "nav-brief" },
  { href: "/watch", label: "Watch", testid: "nav-watch" },
  { href: "/startups", label: "Startups", testid: "nav-startups" },
  { href: "/ask", label: "Ask", testid: "nav-ask" },
  { href: "/drive", label: "Drive", testid: "nav-drive" },
] as const;

/** Wordmark, the "N need you" chip, the BFF status and the mode links. `path` is the current pathname. */
export function Header({ waiting, status, path }: { waiting: number | null; status: BffStatus; path: string }) {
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
          {MODES.map((m) => (
            <a key={m.href} href={url(m.href)} data-testid={m.testid} aria-current={path === m.href ? "page" : undefined}>
              {m.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
