import { useMemo, useState } from "react";
import { List2D } from "./List2D.js";
import { Scene } from "./Scene.js";
import { Sheet } from "./Sheet.js";
import { Trips } from "./Trips.js";
import { factsFor } from "./model.js";
import { usePageHidden, useReducedMotion, useWatch } from "./useWatch.js";
import "./watch.css";

const STATUS_TEXT = { connecting: "Connecting", live: "Live", reconnecting: "Reconnecting" } as const;

/** Watch: every project on one ring. The list shows the same facts for reduced motion and Drive mode (?drive=1 until T-12 owns it). */
export function Watch() {
  const { state, status, loaded } = useWatch();
  const hidden = usePageHidden();
  const reduced = useReducedMotion();
  const params = new URLSearchParams(window.location.search);
  const drive = params.get("drive") === "1";
  const [chosen, setChosen] = useState<"scene" | "list">("scene");
  const [open, setOpen] = useState<string | null>(params.get("project"));
  const forcedList = reduced || drive;
  const view = forcedList || chosen === "list" ? "list" : "scene";
  const facts = useMemo(() => state.projects.map((p) => factsFor(state, p)), [state]);
  const openFacts = facts.find((f) => f.project.id === open);
  const running = facts.reduce((n, f) => n + f.running.length, 0);
  const waiting = facts.reduce((n, f) => n + f.waiting.length, 0);

  return (
    <main className="watch" data-testid="watch" data-view={view} data-paused={hidden} data-merges={state.merges} data-last-merge={state.lastMergeProject ?? ""} data-status={status}>
      <div className="watch__bar">
        <h1 className="watch__title">Watch</h1>
        <p className="watch__sum" data-testid="watch-summary" aria-live="polite">{running} running · {waiting} waiting</p>
        <span className="watch__status" data-testid="watch-status">{STATUS_TEXT[status]}</span>
        {!forcedList && (
          <button type="button" className="watch__toggle" data-testid="view-toggle" onClick={() => setChosen(view === "scene" ? "list" : "scene")}>
            {view === "scene" ? "List" : "Ring"}
          </button>
        )}
      </div>
      {!loaded ? <p className="watch__empty">Loading projects.</p> : view === "scene" ? <Scene facts={facts} onOpen={setOpen} /> : <List2D facts={facts} onOpen={setOpen} />}
      <Trips />
      {openFacts && <Sheet facts={openFacts} onClose={() => setOpen(null)} />}
    </main>
  );
}
