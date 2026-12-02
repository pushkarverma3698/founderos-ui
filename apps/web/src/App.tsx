import { useEffect, useState } from "react";
import { HealthSchema } from "@founderos/contract";
import { Header, type BffStatus } from "./components/Header.js";
import { CommandPalette } from "./components/CommandPalette.js";
import { Home } from "./components/Home.js";
import { useMetrics } from "./components/useMetrics.js";
import { Ask } from "./modes/ask/Ask.js";
import { Brief } from "./modes/brief/Brief.js";
import { Drive } from "./modes/drive/Drive.js";
import { Decide } from "./modes/decide/Decide.js";
import { useDecisions } from "./modes/decide/useDecisions.js";
import { Watch } from "./modes/watch/Watch.js";
import { appPath, url } from "./base.js";
import "./styles.css";

export function App() {
  const [status, setStatus] = useState<BffStatus>("checking");
  const metrics = useMetrics();

  useEffect(() => {
    fetch(url("/api/health"))
      .then((r) => r.json())
      .then((body) => {
        setStatus(HealthSchema.safeParse(body).success ? "ok" : "down");
      })
      .catch(() => setStatus("down"));
  }, []);

  const path = appPath(window.location.pathname);
  const deciding = path === "/decide";
  const decide = useDecisions(deciding);
  const waiting = deciding ? (decide.queue ? decide.queue.length : null) : metrics ? metrics.waiting : null;
  // ?drive=1 opens Drive anywhere except Watch, where it asks for Watch's own car list.
  const driveParam = new URLSearchParams(window.location.search).get("drive") === "1";
  if (path === "/drive" || (driveParam && path !== "/watch")) return <Drive />;
  return (
    <div className="shell">
      <CommandPalette />
      <Header waiting={waiting} status={status} path={path} />
      {path === "/ask" ? <Ask /> : deciding ? <Decide state={decide} /> : path === "/brief" ? <Brief /> : path === "/watch" ? <Watch /> : <Home metrics={metrics} status={status} />}
    </div>
  );
}
