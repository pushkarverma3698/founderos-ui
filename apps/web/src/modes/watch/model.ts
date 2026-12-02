import type { Decision, Event, PrRef, Project, Run } from "@founderos/contract";

export type Merged = { projectId: string; pr: PrRef; at: string };

export interface WatchState {
  projects: Project[];
  runs: Run[];
  decisions: Decision[];
  /** Merges seen on the stream since the page opened. */
  merges: number;
  /** Merge events per project, drives one pulse each. */
  pulses: Record<string, number>;
  merged: Merged[];
  lastMergeProject?: string;
}

export const emptyState: WatchState = { projects: [], runs: [], decisions: [], merges: 0, pulses: {}, merged: [] };

/** Folds one stream event into the state. Replays and repeats are ignored, so a reconnect cannot double a pulse. */
export function applyEvent(s: WatchState, e: Event): WatchState {
  if (e.type === "run.started") {
    return s.runs.some((r) => r.id === e.run.id) ? s : { ...s, runs: [...s.runs, e.run] };
  }
  if (e.type === "decision.new") {
    return s.decisions.some((d) => d.id === e.decision.id) ? s : { ...s, decisions: [...s.decisions, e.decision] };
  }
  if (e.type !== "merge") return s; // ci.red is not a merge; the Watch scene has no row for it yet
  if (s.merged.some((m) => m.projectId === e.projectId && m.pr.number === e.pr.number)) return s;
  return {
    ...s,
    merges: s.merges + 1,
    pulses: { ...s.pulses, [e.projectId]: (s.pulses[e.projectId] ?? 0) + 1 },
    merged: [...s.merged, { projectId: e.projectId, pr: e.pr, at: e.at }],
    lastMergeProject: e.projectId,
  };
}

export interface ProjectFacts {
  project: Project;
  running: Run[];
  waiting: Decision[];
  recentRuns: Run[];
  merged: Merged[];
  pulses: number;
}

/** Everything one node, one list row and the sheet show for a project. */
export function factsFor(s: WatchState, project: Project): ProjectFacts {
  const runs = s.runs.filter((r) => r.projectId === project.id).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const fromRuns: Merged[] = runs.flatMap((r) => r.prs.map((pr) => ({ projectId: project.id, pr, at: r.endedAt ?? r.startedAt })));
  const seen = new Set<number>();
  const merged = [...s.merged.filter((m) => m.projectId === project.id), ...fromRuns]
    .filter((m) => (seen.has(m.pr.number) ? false : (seen.add(m.pr.number), true)))
    .sort((a, b) => b.at.localeCompare(a.at));
  return {
    project,
    running: runs.filter((r) => r.state === "running"),
    waiting: s.decisions.filter((d) => d.projectId === project.id && d.status === "waiting"),
    recentRuns: runs.slice(0, 4),
    merged: merged.slice(0, 5),
    pulses: s.pulses[project.id] ?? 0,
  };
}

/** Position on the ring as percentages of the scene box, plus a 0..1 depth (1 = nearest). Starts at the top. */
export function ringSlot(i: number, n: number): { x: number; y: number; depth: number } {
  const a = (i / Math.max(n, 1)) * Math.PI * 2 - Math.PI / 2;
  const y = 50 + Math.sin(a) * 30;
  return { x: Math.round((50 + Math.cos(a) * 41) * 100) / 100, y: Math.round(y * 100) / 100, depth: (Math.sin(a) + 1) / 2 };
}

/** The first few runs show as satellites; more would only crowd a 40px sphere. */
export const MAX_SATS = 3;
