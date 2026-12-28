import { useCallback, useEffect, useState } from "react";
import { HealthSchema } from "@founderos/contract";
import { Header, type BffStatus } from "./components/Header.js";
import { CommandPalette } from "./components/CommandPalette.js";
import { Home } from "./components/Home.js";
import { useMetrics } from "./components/useMetrics.js";
import { chipCount, useNeeds } from "./components/useNeeds.js";
import { Ask } from "./modes/ask/Ask.js";
import { Brief } from "./modes/brief/Brief.js";
import { Drive } from "./modes/drive/Drive.js";
import { Decide } from "./modes/decide/Decide.js";
import { useDecisions } from "./modes/decide/useDecisions.js";
import { Startups } from "./modes/startups/Startups.js";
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
  // The chip counts everything waiting on him, not only decision cards. The queue length also cues a reload of the list after an answer.
  const [heldAuto, setHeldAuto] = useState(false);
  const [autoRound, setAutoRound] = useState(0);
  const needs = useNeeds(`${decide.queue?.length}:${autoRound}`);
  // Reversible decisions with a default are the assistant's to take, unless he held the batch: then they are ordinary cards again.
  const auto = heldAuto ? [] : (needs?.auto ?? []);
  const autoIds = new Set(auto.map((n) => n.id));
  const cards = decide.queue ? decide.queue.filter((d) => !autoIds.has(d.id)).length : null;
  const waiting = chipCount(needs, deciding ? cards : null);
  const batch = { auto, onHold: useCallback(() => setHeldAuto(true), []), onDone: useCallback(() => setAutoRound((n) => n + 1), []) };
  // ?drive=1 opens Drive anywhere except Watch, where it asks for Watch's own car list.
  const driveParam = new URLSearchParams(window.location.search).get("drive") === "1";
  if (path === "/drive" || (driveParam && path !== "/watch")) return <Drive />;
  return (
    <div className="shell">
      <CommandPalette />
      <Header waiting={waiting} status={status} path={path} />
      {path === "/ask" ? <Ask /> : deciding ? <Decide state={decide} needs={needs?.needs} batch={batch} /> : path === "/brief" ? <Brief /> : path === "/watch" ? <Watch /> : path === "/startups" ? <Startups /> : <Home metrics={metrics} status={status} waiting={waiting} />}
    </div>
  );
}
