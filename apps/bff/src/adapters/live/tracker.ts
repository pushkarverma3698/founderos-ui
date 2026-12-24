import type { Exec } from "./exec.js";

export type TrackerRow = Record<string, string>;
export type TrackerProject = { project: string; repo: string; base: string };
export type Waiting = { project: string; task: string };

const TASK_RE = /^T-\d+$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function parseJson(text: string): unknown[] {
  const v: unknown = JSON.parse(text);
  if (!Array.isArray(v)) throw new Error("tracker: expected a JSON array");
  return v;
}

/** Thin wrapper over the `tracker` CLI. Reads are JSON; writes are `unblock` and `add`. */
export function createTracker(exec: Exec) {
  return {
    /** `tracker needs --json` is a list of "<project> T-n | age | title | blocker | default" lines. Only the first two fields are used. */
    async needs(): Promise<Waiting[]> {
      const out: Waiting[] = [];
      for (const line of parseJson(await exec("tracker", ["needs", "--json"]))) {
        const m = typeof line === "string" ? /^(\S+) (T-\d+) \|/.exec(line) : null;
        // Rows waiting on someone else ("needs stakeholder:") are not his questions and never reach Decide.
        const who = typeof line === "string" ? /\| needs (\w+):/.exec(line)?.[1]?.toLowerCase() : undefined;
        if (m?.[1] && m[2] && (who === undefined || who === "founder")) out.push({ project: m[1], task: m[2] });
      }
      return out;
    },
    async list(project: string): Promise<TrackerRow[]> {
      return parseJson(await exec("tracker", ["list", "--project", project, "--json"])).filter(isRecord).map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" ? v : ""])),
      );
    },
    async projects(): Promise<TrackerProject[]> {
      const out: TrackerProject[] = [];
      for (const p of parseJson(await exec("tracker", ["projects", "--json"]))) {
        if (isRecord(p) && typeof p.project === "string" && typeof p.code_repo === "string") {
          out.push({ project: p.project, repo: p.code_repo, base: typeof p.base === "string" ? p.base : "main" });
        }
      }
      return out;
    },
    /** `tracker add` prints "added T-n: <title>" then the tracker file's URL. `--notes=` and `--` keep text that starts with "-" from being read as flags. */
    async add(project: string, type: string, notes: string, title: string): Promise<{ cardId: string; url?: string }> {
      const out = await exec("tracker", ["add", "--project", project, "--type", type, `--notes=${notes}`, "--", title]);
      const id = /^added (T-\d+):/m.exec(out)?.[1];
      if (!id) throw new Error(`tracker add: could not read the new id from: ${out.slice(0, 200)}`);
      const url = out.split("\n").map((l) => l.trim()).find((l) => /^https:\/\//.test(l));
      return { cardId: id, ...(url ? { url } : {}) };
    },
    async park(project: string, task: string): Promise<void> {
      if (!TASK_RE.test(task)) throw new Error(`bad task id ${task}`);
      await exec("tracker", ["park", task, "--project", project]);
    },
    /** Records a note on the row without changing its status. */
    async note(project: string, task: string, text: string): Promise<void> {
      if (!TASK_RE.test(task)) throw new Error(`bad task id ${task}`);
      await exec("tracker", ["note", task, "--project", project, "--", text]);
    },
    async unblock(project: string, task: string, how: { note: string } | { takeDefault: true }): Promise<void> {
      if (!TASK_RE.test(task)) throw new Error(`bad task id ${task}`);
      const tail = "note" in how ? [`--note=${how.note}`] : ["--take-default"];
      await exec("tracker", ["unblock", task, "--project", project, ...tail]);
    },
  };
}
export type Tracker = ReturnType<typeof createTracker>;
