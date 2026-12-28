import { readFile } from "node:fs/promises";
import { collectLines } from "../../brief.js";
import { IdeaTypeSchema, releaseText, type Brief, type BriefLine, type Decision, type Event, type IdeaCreated, type IdeaDraft, type IdeaPreview, type Project, type Release, type RoutineStart, type Run } from "@founderos/contract";
import { draftIdea, notesFor } from "../../ideas/classify.js";
import { InvalidInputError, type Adapter, type DecisionAction, type WaitingPr } from "../types.js";
import { hasDefault } from "../../decision-default.js";
import { fixQuestionsItem, parseDecisionId, toDecision } from "./decisions.js";
import { createLogOnce, realExec, type Exec, type LogOnce } from "./exec.js";
import { createAutomerge } from "./automerge.js";
import { createLogins } from "./logins.js";
import { createGithub } from "./github.js";
import { createRoutines, UNIT_NAME_RE, type ReadText } from "./routines.js";
import { createDeployed, type ReadDeployed } from "./deployed.js";
import { releaseLine } from "./release.js";
import { createStartups } from "./startups.js";
import { createHitl, type HitlOptions } from "./hitl.js";
import { createTracker } from "./tracker.js";

/** The default reads nothing, so a test never touches the real /opt; the server passes realReadDeployed. */
const noDeployedFile: ReadDeployed = async () => { throw new Error("no deployed-file reader"); };
const spread = (release: Release | undefined): { release?: Release } => (release ? { release } : {});
const SEEN_RUNS_CAP = 500;
// Every read below goes through the gh client (TTL + If-None-Match): an unchanged answer is a free 304, so these are ceilings, not spend.
const CI_POLL_MS = 5 * 60_000; // 8 repos x 12 polls an hour = 96 asks, most of them free 304s
const RELEASE_POLL_MS = 15 * 60_000; // 8 repos x 4 polls an hour x 1-4 asks; a 404 (no beta) is remembered for 6 h
const ACK_MS = 24 * 60 * 60_000;
const WAITING_FRESH_MS = 60_000; // two missed 30 s polls and a read asks the tracker itself

export type LiveOptions = { exec?: Exec; readText?: ReadText; readDeployed?: ReadDeployed; deployedFiles?: Record<string, string>; now?: () => number; pollMs?: number; ciPollMs?: number; releasePollMs?: number; logOnce?: LogOnce; hitl?: HitlOptions };

/** Adapter over the real tracker, `gh api` and systemd. Writes only `tracker unblock`, `tracker add` and the one narrow `sudo systemctl start`. */
export function createLiveAdapter(opts: LiveOptions = {}): Adapter {
  const exec = opts.exec ?? realExec;
  const now = opts.now ?? Date.now;
  const logOnce = opts.logOnce ?? createLogOnce();
  const tracker = createTracker(exec);
  const hitl = createHitl(logOnce, opts.hitl);
  const github = createGithub(exec, logOnce);
  const routines = createRoutines(exec, logOnce, opts.readText);
  const automerge = createAutomerge(exec, logOnce);
  const readText: ReadText = opts.readText ?? ((p) => readFile(p, "utf8"));
  const logins = createLogins(readText, logOnce);
  const acked = new Map<string, number>(); // BFF state only: stuck-PR and login items taken as "I'll do it", hidden until they lapse
  const applied = new Map<string, Decision>(); // BFF state only: decisions written this run, shown as done

  const deployedSha = createDeployed(opts.readDeployed ?? noDeployedFile, logOnce, opts.deployedFiles);
  const releaseCache = new Map<string, { at: number; release: Release | undefined }>();
  async function nextAutomerge(): Promise<string | null> {
    try {
      return await exec("systemctl", ["show", "pr-automerge.timer", "-p", "NextElapseUSecRealtime", "--timestamp=unix"]);
    } catch {
      // allow-failopen: without the timer the line just omits "merges itself at"
      return null;
    }
  }
  /** Always asks GitHub. A failure keeps the last answer, logged once. */
  async function refreshRelease(repo: string, nextRun: string | null): Promise<Release | undefined> {
    try {
      const deployed = await deployedSha(repo); // a file read, no gh call
      const release = releaseLine({ ...(await github.releaseInputs(repo, deployed !== null)), nextRun, deployed }, now());
      releaseCache.set(repo, { at: now(), release });
      return release;
    } catch (err) {
      // allow-failopen: the release line is a hint; the stale one stays until the next poll
      logOnce(`release:${repo}`, `gh release ${repo}: ${String(err)}`);
      return releaseCache.get(repo)?.release;
    }
  }
  async function release(repo: string, base: string): Promise<Release | undefined> {
    if (base === "main") return undefined; // no beta branch, no release line, no calls
    const hit = releaseCache.get(repo);
    if (hit && now() - hit.at < RELEASE_POLL_MS) return hit.release;
    return refreshRelease(repo, await nextAutomerge());
  }
  async function pollRelease(): Promise<void> {
    const nextRun = await nextAutomerge();
    for (const p of await tracker.projects().catch(() => [])) if (p.base !== "main") await refreshRelease(p.repo, nextRun);
  }

  /** `tracker needs` takes ~4 s and each `tracker list` ~0.7 s on the VPS, so the per-project lists run in parallel. */
  async function waiting(): Promise<Decision[]> {
    const needs = await tracker.needs();
    const lists = await Promise.all(
      [...new Set(needs.map((n) => n.project))].map(async (project) => {
        const want = new Set(needs.filter((n) => n.project === project).map((n) => n.task));
        return (await tracker.list(project)).filter((row) => want.has(row.task ?? "") && row.status === "Blocked").map((row) => ({ project, row, d: toDecision(project, row, now()) }));
      }),
    );
    const flat = lists.flat();
    const fix = fixQuestionsItem(flat.filter((x) => !x.d).map((x) => ({ project: x.project, task: x.row.task ?? "", askedAt: new Date(Date.parse(x.row.asked || x.row.updated || "") || now()).toISOString() })));
    const t = now();
    const [stuck, expiring] = await Promise.all([automerge.stuck(t), logins.expiring(t)]);
    const extra = [...stuck, ...expiring].filter((d) => (acked.get(d.id) ?? 0) <= t);
    const list = [...flat.flatMap((x) => (x.d && (acked.get(x.d.id) ?? 0) <= t ? [x.d] : [])), ...(fix && (acked.get(fix.id) ?? 0) <= t ? [fix] : []), ...extra].sort((a, b) => a.askedAt.localeCompare(b.askedAt));
    lastWaiting = { at: now(), list };
    return list;
  }
  // The 30 s poll keeps this fresh, so opening Decide answers at once. Any write clears it: the next read sees the write.
  let lastWaiting: { at: number; list: Decision[] } | undefined;
  const cachedWaiting = async (): Promise<Decision[]> =>
    lastWaiting && now() - lastWaiting.at < WAITING_FRESH_MS ? lastWaiting.list.filter((d) => (acked.get(d.id) ?? 0) <= now()) : waiting();

  const listDecisions = async (): Promise<Decision[]> => {
    const open = await cachedWaiting();
    const ids = new Set(open.map((d) => d.id));
    return [...open, ...[...applied.values()].filter((d) => !ids.has(d.id))];
  };

  const ci = (repo: string, base: string): Promise<Project["ciState"]> => github.ciState(repo, base); // cached 60 s by the gh client

  /** A project name reaches argv or a unit name only if it is well formed and the tracker lists it. */
  async function knownProject(id: string): Promise<void> {
    if (!UNIT_NAME_RE.test(id)) throw new InvalidInputError(`bad project name ${JSON.stringify(id)}`);
    if (!(await tracker.projects()).some((p) => p.project === id)) throw new InvalidInputError(`unknown project ${id}`);
  }

  /** Claude names a project the way he does: the tracker id, owner/repo or the bare repo, any case. */
  async function repoOf(id: string): Promise<string> {
    const want = id.trim().toLowerCase();
    const all = await tracker.projects();
    const p =
      all.find((x) => x.project === id) ??
      all.find((x) => x.project.toLowerCase() === want || x.repo.toLowerCase() === want) ??
      all.find((x) => x.repo.toLowerCase().split("/")[1] === want);
    if (!p) throw new InvalidInputError(`unknown project ${id}`);
    return p.repo;
  }

  async function listProjects(): Promise<Project[]> {
    const [projects, open, notes] = await Promise.all([tracker.projects(), waiting(), routines.lastNotes()]);
    return Promise.all(
      projects.map(async (p): Promise<Project> => {
        const run = await routines.lastRun(p.project);
        const lastRunAt = [run?.startedAt, notes.get(p.project)].filter((x): x is string => !!x).sort().at(-1);
        return {
          id: p.project,
          name: p.project,
          repo: p.repo,
          decisionsWaiting: open.filter((d) => d.projectId === p.project).length,
          ...(lastRunAt ? { lastRunAt } : {}),
          ciState: await ci(p.repo, p.base),
          ...spread(await release(p.repo, p.base)),
        };
      }),
    );
  }

  async function listRuns(): Promise<Run[]> {
    const projects = await tracker.projects();
    const runs: Run[] = [];
    for (const p of projects) {
      const run = await routines.lastRun(p.project);
      if (!run) continue;
      const to = Date.parse(run.endedAt ?? new Date(now()).toISOString()) + 5 * 60_000;
      const prs = (await github.mergedPrs(p.repo))
        .filter((pr) => Date.parse(pr.mergedAt) >= Date.parse(run.startedAt) && Date.parse(pr.mergedAt) <= to)
        .map(({ number, title, url, proof }) => ({ number, title, url, ...(proof ? { proof } : {}) }));
      runs.push({ id: `${p.project}@${run.startedAt}`, projectId: p.project, ...run, prs, ci: await ci(p.repo, p.base) });
    }
    return runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  async function getBrief(since: Date): Promise<Brief> {
    const [projects, decisions, runs] = await Promise.all([listProjects(), waiting(), listRuns()]);
    const from = since.getTime();
    const generatedAt = new Date(now()).toISOString();
    const lines = (id: string): BriefLine[] => collectLines(id, runs, decisions, from);
    return {
      since: since.toISOString(),
      generatedAt,
      projects: projects
        .map((p) => {
          const l = lines(p.id);
          if (p.ciState === "red") l.unshift({ kind: "ci-red", text: "CI is red", at: generatedAt });
          return { projectId: p.id, name: p.name, ciState: p.ciState, lines: l, ...(p.release ? { release: releaseText(p.release) } : {}) };
        })
        .filter((p) => p.lines.length > 0),
    };
  }

  async function listWaitingPrs(): Promise<WaitingPr[]> {
    const projects = await tracker.projects();
    const lists = await Promise.all(projects.map(async (p) => (await github.openPrs(p.repo)).map((pr): WaitingPr => ({ id: `pr-${p.repo.split("/").pop()}-${pr.number}`, project: p.project, number: pr.number, title: pr.title, url: pr.url, openedAt: pr.openedAt }))));
    return lists.flat();
  }

  const listeners = new Set<(event: Event) => void>();
  const seen = new Set<string>();
  const seenRuns = new Map<string, number>(); // run key -> when first seen; capped so it cannot grow forever
  let startedAt = 0;
  let primed = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let ciTimer: ReturnType<typeof setInterval> | undefined;
  let releaseTimer: ReturnType<typeof setInterval> | undefined;
  /** One ci.red per run that ended red on a project's base branch (and main) after this poll started. Runs that finished before it are history, not news. */
  async function pollCi(): Promise<void> {
    try {
      for (const p of await tracker.projects()) {
        const key = (id: number) => `${p.repo}#${id}`;
        let runs;
        try {
          runs = await github.failedRuns(p.repo, [p.base, "main"]);
        } catch (err) {
          // allow-failopen: one unreadable repo must not stop the others; the next poll retries
          logOnce(`runs:${p.repo}`, `gh runs ${p.repo}: ${String(err)}`);
          continue;
        }
        try {
          for (const g of await github.greenWorkflows(p.repo, [p.base, "main"])) for (const l of listeners) l({ type: "ci.green", at: new Date(now()).toISOString(), projectId: p.project, workflow: g.name, branch: g.branch });
        } catch (err) {
          // allow-failopen: a missed green only leaves an alert armed one more poll
          logOnce(`green:${p.repo}`, `gh green ${p.repo}: ${String(err)}`);
        }
        for (const r of runs) {
          if (seenRuns.has(key(r.id)) || Date.parse(r.completedAt) < startedAt) continue;
          seenRuns.set(key(r.id), now());
          for (const l of listeners) l({ type: "ci.red", at: r.completedAt, projectId: p.project, runId: r.id, workflow: r.name, branch: r.branch, run: { title: `${r.name} on ${r.branch}`, url: r.url } });
        }
      }
      while (seenRuns.size > SEEN_RUNS_CAP) seenRuns.delete(seenRuns.keys().next().value as string);
    } catch (err) {
      // allow-failopen: the next poll retries
      logOnce("poll-ci", `ci poll: ${String(err)}`);
    }
  }
  async function tick(): Promise<void> {
    try {
      for (const d of await waiting()) {
        if (primed && !seen.has(d.id)) for (const l of listeners) l({ type: "decision.new", at: d.askedAt, decision: d });
        seen.add(d.id);
      }
      primed = true;
    } catch (err) {
      // allow-failopen: the next poll retries; the feed just misses a beat
      logOnce("poll", `decision poll: ${String(err)}`);
    }
  }

  return {
    getBrief,
    listDecisions,
    listProjects,
    async getProject(id) {
      return (await listProjects()).find((p) => p.id === id);
    },
    listRuns,
    listWaitingPrs,
    listStartups: createStartups(readText, logOnce, now),
    listApprovals: hitl.list,
    decideApproval: hitl.decide,
    async applyDecision(id: string, action: DecisionAction): Promise<void> {
      const ref = parseDecisionId(id);
      const d = (await waiting()).find((x) => x.id === id);
      if (d && d.kind && d.kind !== "tracker" && d.kind !== "todo") {
        // Nothing to write: the PR or the login is fixed by hand. Taking the default or answering says "I'll do it" and hides the item for a day; it returns if still true.
        acked.set(id, now() + ACK_MS);
        applied.set(id, { ...d, status: "done" });
        lastWaiting = undefined;
        return;
      }
      if (!ref || !d) throw new Error(`no waiting tracker row for ${id}`);
      if (action.kind === "done") {
        await tracker.unblock(ref.project, ref.task, { note: `done by Pushkar ${new Date(now()).toISOString()}` });
      } else if (action.kind === "cant") {
        // The row stays blocked; the note tells the routine why, and the app hides it for a day.
        await tracker.note(ref.project, ref.task, `Pushkar can't do this yet${action.text ? `: ${action.text}` : ""} (${new Date(now()).toISOString()})`);
        acked.set(id, now() + ACK_MS);
      } else if (action.kind === "default") {
        if (!hasDefault(d)) throw new Error(`${id} has no default to take`);
        await tracker.unblock(ref.project, ref.task, { takeDefault: true });
      } else {
        await tracker.unblock(ref.project, ref.task, { note: action.text });
      }
      applied.set(id, { ...d, status: "done" });
      lastWaiting = undefined;
    },
    githubLimit: () => github.limit(),
    async prHead(projectId: string, pr: number): Promise<string> {
      const repo = await repoOf(projectId);
      try {
        return await github.prHead(repo, pr);
      } catch (err) {
        if (github.isLimitError(err)) throw new InvalidInputError(`GitHub limit reached, so I can't read PR ${pr} on ${projectId} right now`);
        throw new InvalidInputError(`I can't find PR ${pr} on ${projectId}`);
      }
    },
    async prInfo(projectId: string, pr: number) {
      const repo = await repoOf(projectId);
      try {
        return await github.prRefs(repo, pr);
      } catch {
        throw new InvalidInputError(`I can't find PR ${pr} on ${projectId}`);
      }
    },
    /** Runs from a card he said yes to, or straight from Ask when the policy says act (a merge to beta). Green CI at the pinned head first: the founder's merge rule, not a prompt. */
    async mergePr(projectId: string, pr: number, headSha: string) {
      const repo = await repoOf(projectId);
      const state = await github.liveCiState(repo, headSha).catch((err: unknown) => {
        if (github.isLimitError(err)) throw new InvalidInputError(`GitHub limit reached, so I can't check CI on PR ${pr} and did not merge it`);
        throw new InvalidInputError(`I can't read CI on PR ${pr}, so I did not merge it`);
      });
      if (state !== "green") throw new InvalidInputError(`CI is ${state === "red" ? "red" : "not green yet"} on PR ${pr}, so I did not merge it`);
      try {
        return { merged: true as const, sha: await github.merge(repo, pr, headSha) };
      } catch (err) {
        const why = String((err as { stderr?: unknown }).stderr ?? (err as Error).message ?? err).split("\n").find((l) => l.trim()) ?? "unknown error";
        throw new InvalidInputError(`GitHub refused the merge: ${why.trim()}`);
      }
    },
    async parkTask(projectId: string, taskId: string): Promise<void> {
      await knownProject(projectId);
      if (!/^T-\d+$/.test(taskId)) throw new InvalidInputError(`bad task id ${JSON.stringify(taskId)}`);
      await tracker.park(projectId, taskId);
    },
    async previewIdea(text: string): Promise<IdeaPreview> {
      const names = (await tracker.projects()).map((p) => p.project);
      const { projectId, matched, type, card } = draftIdea(text, names.map((id) => ({ id, name: id })));
      return { projectId, matched, type, card, projects: names };
    },
    async createIdea(draft: IdeaDraft): Promise<IdeaCreated> {
      await knownProject(draft.projectId);
      const type = IdeaTypeSchema.parse(draft.type);
      const title = draft.card.title.replace(/\s+/g, " ").trim();
      if (!title) throw new InvalidInputError("the card needs a title");
      const made = await tracker.add(draft.projectId, type, notesFor(draft.card), title);
      return { ...made, projectId: draft.projectId };
    },
    async startRoutine(projectId: string): Promise<RoutineStart> {
      await knownProject(projectId);
      const watchUrl = `/watch?project=${projectId}`;
      if (await routines.isRunning(projectId)) return { projectId, state: "already-running", watchUrl };
      await routines.start(projectId);
      return { projectId, state: "started", watchUrl };
    },
    /** The tracker has no push: one shared poll for every open client emits decisions that were not there before. */
    subscribe(listener: (event: Event) => void) {
      listeners.add(listener);
      if (!timer) {
        startedAt = now();
        void tick();
        void pollCi();
        void pollRelease();
        releaseTimer = setInterval(() => void pollRelease(), opts.releasePollMs ?? RELEASE_POLL_MS);
        ciTimer = setInterval(() => void pollCi(), opts.ciPollMs ?? CI_POLL_MS);
        timer = setInterval(() => void tick(), opts.pollMs ?? 30_000);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer) {
          clearInterval(timer);
          timer = undefined;
          clearInterval(ciTimer);
          ciTimer = undefined;
          clearInterval(releaseTimer);
          releaseTimer = undefined;
          seen.clear();
          seenRuns.clear();
          primed = false;
        }
      };
    },
  };
}
