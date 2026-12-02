import { url } from "../../base.js";
import { useEffect, useState } from "react";
import { DecisionListSchema, ProjectListSchema, RunListSchema } from "@founderos/contract";
import { connectEvents, type EventsStatus } from "../../events.js";
import { applyEvent, emptyState, type WatchState } from "./model.js";

/** Projects, runs and decisions from the BFF, kept current by the event stream. */
export function useWatch(): { state: WatchState; status: EventsStatus; loaded: boolean } {
  const [state, setState] = useState<WatchState>(emptyState);
  const [status, setStatus] = useState<EventsStatus>("connecting");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let live = true;
    const get = (path: string) => fetch(url(path)).then((r) => r.json());
    // Stream first, so an event that lands while the lists load is folded in, not lost.
    const stop = connectEvents((e) => live && setState((s) => applyEvent(s, e)), (s) => live && setStatus(s));
    Promise.all([get("/api/projects"), get("/api/runs"), get("/api/decisions")])
      .then(([p, r, d]) => {
        const projects = ProjectListSchema.safeParse(p);
        const runs = RunListSchema.safeParse(r);
        const decisions = DecisionListSchema.safeParse(d);
        if (!live || !projects.success || !runs.success || !decisions.success) return;
        setState((s) => ({
          ...s,
          projects: projects.data.projects,
          // Keep what the stream already added; the lists win on ids they both carry.
          runs: [...runs.data.runs, ...s.runs.filter((x) => !runs.data.runs.some((y) => y.id === x.id))],
          decisions: [...decisions.data.decisions, ...s.decisions.filter((x) => !decisions.data.decisions.some((y) => y.id === x.id))],
        }));
        setLoaded(true);
      })
      // allow-failopen: the lists stay empty and the status chip shows the stream; a reload retries
      .catch(() => undefined);
    return () => {
      live = false;
      stop();
    };
  }, []);

  return { state, status, loaded };
}

/** True while the tab is hidden: the scene pauses its animations. */
export function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return hidden;
}

/** True when the OS asks for less motion. */
export function useReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setReduced(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduced;
}
