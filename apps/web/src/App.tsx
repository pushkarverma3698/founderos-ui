import { useEffect, useState } from "react";
import { HealthSchema } from "@founderos/contract";
import { Header, type BffStatus } from "./components/Header.js";
import { Home } from "./components/Home.js";
import { useMetrics } from "./components/useMetrics.js";
import { Ask } from "./modes/ask/Ask.js";
import { Watch } from "./modes/watch/Watch.js";
import "./styles.css";

export function App() {
  const [status, setStatus] = useState<BffStatus>("checking");
  const metrics = useMetrics();

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((body) => {
        setStatus(HealthSchema.safeParse(body).success ? "ok" : "down");
      })
      .catch(() => setStatus("down"));
  }, []);

  const asking = window.location.pathname === "/ask";
  const watching = window.location.pathname === "/watch";
  return (
    <div className="shell">
      <Header waiting={metrics ? metrics.waiting : null} status={status} asking={asking} watching={watching} />
      {asking ? <Ask /> : watching ? <Watch /> : <Home metrics={metrics} status={status} />}
    </div>
  );
}
