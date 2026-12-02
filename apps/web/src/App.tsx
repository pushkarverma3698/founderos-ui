import { useEffect, useState } from "react";
import { HealthSchema } from "@founderos/contract";
import { Header, type BffStatus } from "./components/Header.js";
import { Home } from "./components/Home.js";
import { useMetrics } from "./components/useMetrics.js";
import { Ask } from "./modes/ask/Ask.js";
import { Brief } from "./modes/brief/Brief.js";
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
  return (
    <div className="shell">
      <Header waiting={metrics ? metrics.waiting : null} status={status} asking={asking} />
      {asking ? <Ask /> : window.location.pathname === "/brief" ? <Brief /> : <Home metrics={metrics} status={status} />}
    </div>
  );
}
