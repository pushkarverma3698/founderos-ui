import { useEffect, useState } from "react";
import { HealthSchema } from "@founderos/contract";
import { Metrics } from "./components/Metrics.js";
import { LookSwitch } from "./looks/LookSwitch.js";
import { useLook } from "./looks/useLook.js";
import { Ask } from "./modes/ask/Ask.js";
import { BackdropHost } from "./scene/BackdropHost.js";
import "./styles.css";

type Status = "checking" | "ok" | "down";

export function App() {
  const [status, setStatus] = useState<Status>("checking");
  const { look, tokens, setLook } = useLook();

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((body) => {
        setStatus(HealthSchema.safeParse(body).success ? "ok" : "down");
      })
      .catch(() => setStatus("down"));
  }, []);

  const asking = window.location.pathname === "/ask";
  return (
    <>
      <BackdropHost tokens={tokens} />
      <header className="topbar">
        <Metrics />
      </header>
      <nav className="nav-mode" aria-label="Mode">
        <a href="/" aria-current={asking ? undefined : "page"}>Home</a>
        <a href="/ask" data-testid="nav-ask" aria-current={asking ? "page" : undefined}>Ask</a>
      </nav>
      {asking ? <Ask /> : <main className="stage">
        <section className="card" data-status={status}>
          <p className="card__eyebrow">
            <i className="dot" />
            {tokens.eyebrow}
          </p>
          <h1 className="card__title">FounderOS</h1>
          <p className="card__tagline">Your command centre, in one place.</p>
          <div className="card__rule" />
          <div className="card__status">
            <span className="card__label">Backend</span>
            <span className="pill">
              <i className="dot dot--live" />
              <span data-testid="bff-status">
                {status === "ok" ? "BFF ok" : status === "down" ? "BFF down" : "Checking BFF"}
              </span>
            </span>
          </div>
        </section>
      </main>}
      <LookSwitch look={look} onChange={setLook} />
    </>
  );
}
