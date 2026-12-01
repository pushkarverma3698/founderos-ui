import type { Brief, BriefLine, Decision, Event, IdeaCreated, IdeaPreview, Project, Run } from "@founderos/contract";
import { buildDecisions } from "./mock-decisions.js";
import { buildProjects, buildRuns } from "./mock-data.js";
import type { Adapter } from "./types.js";

export type MockOptions = { now?: () => number; eventEveryMs?: number };

/** In-memory adapter with invented data. State resets on restart. */
export function createMockAdapter(opts: MockOptions = {}): Adapter {
  const now = opts.now ?? Date.now;
  const eventEveryMs = opts.eventEveryMs ?? 4000;
  const projects: Project[] = buildProjects();
  const decisions: Decision[] = buildDecisions(now());
  const runs: Run[] = buildRuns(now());
  const listeners = new Set<(e: Event) => void>();
  const ideas: IdeaCreated[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  let tick = 0;

  const iso = (): string => new Date(now()).toISOString();
  const emit = (e: Event): void => listeners.forEach((l) => l(e));
  const projectAt = (n: number): Project => projects[n % projects.length] as Project;
  const withWaiting = (p: Project): Project => ({
    ...p,
    decisionsWaiting: decisions.filter((d) => d.projectId === p.id && d.status === "waiting").length,
    lastRunAt: runs.filter((r) => r.projectId === p.id).map((r) => r.startedAt).sort().at(-1),
  });

  function step(): void {
    const n = tick++;
    const project = projectAt(n);
    const stage = n % 3;
    if (stage === 0) {
      const run: Run = {
        id: `run-live-${n}`,
        projectId: project.id,
        routine: "nightly-build",
        startedAt: iso(),
        state: "running",
        prs: [],
        ci: project.ciState,
      };
      runs.push(run);
      emit({ type: "run.started", at: run.startedAt, run });
    } else if (stage === 1) {
      const pr = { number: 500 + n, title: `Tidy pass ${n}`, url: `https://example.invalid/${project.id}/pull/${500 + n}` };
      const run = runs.findLast((r) => r.projectId === project.id && r.state === "running");
      if (run) run.prs.push(pr);
      emit({ type: "merge", at: iso(), projectId: project.id, pr });
    } else {
      const decision: Decision = {
        id: `d-live-${n}`,
        projectId: project.id,
        taskId: `T-${900 + n}`,
        title: `New question ${n}`,
        question: "Go ahead with the suggested default?",
        default: "Go ahead",
        reason: "other",
        reversible: true,
        askedAt: iso(),
        status: "waiting",
      };
      decisions.push(decision);
      emit({ type: "decision.new", at: decision.askedAt, decision });
    }
  }

  return {
    async getBrief(since: Date): Promise<Brief> {
      const from = since.getTime();
      const lines = (projectId: string): BriefLine[] => {
        const out: BriefLine[] = [];
        for (const r of runs.filter((x) => x.projectId === projectId && Date.parse(x.startedAt) >= from)) {
          for (const pr of r.prs) out.push({ kind: "merged", text: `Merged #${pr.number}: ${pr.title}`, at: r.endedAt ?? r.startedAt });
          if (r.state === "failed") out.push({ kind: "run", text: `${r.routine} failed`, at: r.endedAt ?? r.startedAt });
          if (r.state === "running") out.push({ kind: "run", text: `${r.routine} is running`, at: r.startedAt });
        }
        for (const d of decisions.filter((x) => x.projectId === projectId && x.status === "waiting" && Date.parse(x.askedAt) >= from)) {
          out.push({ kind: "decision", text: `Needs you: ${d.title}`, at: d.askedAt });
        }
        return out.sort((a, b) => b.at.localeCompare(a.at));
      };
      return {
        since: since.toISOString(),
        generatedAt: iso(),
        projects: projects
          .map((p) => {
            const l = lines(p.id);
            if (p.ciState === "red") l.unshift({ kind: "ci-red", text: "CI is red", at: iso() });
            return { projectId: p.id, name: p.name, ciState: p.ciState, lines: l };
          })
          .filter((p) => p.lines.length > 0),
      };
    },
    async listDecisions() {
      return decisions.map((d) => ({ ...d }));
    },
    async listProjects() {
      return projects.map(withWaiting);
    },
    async getProject(id) {
      const p = projects.find((x) => x.id === id);
      return p ? withWaiting(p) : undefined;
    },
    async listRuns() {
      return runs.map((r) => ({ ...r, prs: [...r.prs] }));
    },
    async applyDecision(id: string) {
      const d = decisions.find((x) => x.id === id);
      if (d) d.status = "done";
    },
    async previewIdea(text: string): Promise<IdeaPreview> {
      const lower = text.toLowerCase();
      const hit = projects.find((p) => lower.includes(p.name.split(" ")[0]?.toLowerCase() ?? "")) ?? projectAt(0);
      const title = text.trim().split(/\s+/).slice(0, 8).join(" ");
      return { projectId: hit.id, card: { title, criteria: [`${title} works end to end`, "A test proves it", "Nothing else changes"] } };
    },
    async createIdea(text: string): Promise<IdeaCreated> {
      const { projectId } = await this.previewIdea(text);
      const created = { cardId: `T-${100 + ideas.length}`, projectId };
      ideas.push(created);
      return created;
    },
    subscribe(listener) {
      listeners.add(listener);
      timer ??= setInterval(step, eventEveryMs);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer) {
          clearInterval(timer);
          timer = undefined;
        }
      };
    },
  };
}
