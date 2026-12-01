import { readFile } from "node:fs/promises";
import type { RunState } from "@founderos/contract";
import type { Exec, LogOnce } from "./exec.js";

export const NOTIFY_LOG = "/var/log/telegram/notify-claude-agent.jsonl";
export type RoutineRun = { routine: string; startedAt: string; endedAt?: string; state: RunState };
export type ReadText = (path: string) => Promise<string>;

const SHOW = ["ActiveState", "Result", "ExecMainStartTimestamp", "ExecMainExitTimestamp", "ActiveEnterTimestamp"];

/** systemd prints "Tue 2026-12-01 06:31:00 UTC"; empty means it never ran. */
function parseStamp(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = Date.parse(s.replace(/^[A-Za-z]{3} /, ""));
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/** A project name that is safe to put in a unit name. Checked before every systemctl call. */
export const UNIT_NAME_RE = /^[a-z0-9][a-z0-9-]*$/;

export function parseShow(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i)] = line.slice(i + 1).trim();
  }
  return out;
}

/** Last run of each `claude-routine@<name>.service`. On a Mac there is no systemctl: returns [] and logs once. */
export function createRoutines(exec: Exec, logOnce: LogOnce, readText: ReadText = (p) => readFile(p, "utf8")) {
  return {
    /** True when systemd says the unit is active or activating. Errors propagate: never start a routine blind. */
    async isRunning(name: string): Promise<boolean> {
      const state = parseShow(await exec("systemctl", ["show", `claude-routine@${name}.service`, "-p", "ActiveState"])).ActiveState;
      return state === "active" || state === "activating";
    },
    /** The one sudo the BFF has: a sudoers drop-in allows exactly `systemctl start claude-routine@*.service`. */
    async start(name: string): Promise<void> {
      await exec("sudo", ["-n", "systemctl", "start", `claude-routine@${name}.service`]);
    },
    async lastRun(name: string): Promise<RoutineRun | undefined> {
      let props: Record<string, string>;
      try {
        props = parseShow(await exec("systemctl", ["show", `claude-routine@${name}.service`, ...SHOW.map((p) => `-p${p}`)]));
      } catch (err) {
        // allow-failopen: no systemd here (a Mac); routine runs are simply empty
        logOnce("systemctl", `routine runs unavailable (systemctl): ${String(err)}`);
        return undefined;
      }
      const startedAt = parseStamp(props.ExecMainStartTimestamp) ?? parseStamp(props.ActiveEnterTimestamp);
      if (!startedAt) return undefined;
      const active = props.ActiveState === "active" || props.ActiveState === "activating";
      const endedAt = active ? undefined : parseStamp(props.ExecMainExitTimestamp);
      const state: RunState = active ? "running" : props.Result === "success" ? "ok" : "failed";
      return { routine: name, startedAt, ...(endedAt ? { endedAt } : {}), state };
    },
    /** Newest Telegram note per repo name, from the read-only notify log. */
    async lastNotes(): Promise<Map<string, string>> {
      const out = new Map<string, string>();
      let text: string;
      try {
        text = await readText(NOTIFY_LOG);
      } catch (err) {
        // allow-failopen: the log only exists on the VPS; without it lastRunAt falls back to systemd
        logOnce("notify-log", `notify log unavailable: ${String(err)}`);
        return out;
      }
      for (const line of text.split("\n").slice(-500)) {
        try {
          const row: unknown = JSON.parse(line);
          if (typeof row === "object" && row !== null && "repo" in row && "ts" in row && typeof row.repo === "string" && typeof row.ts === "string" && row.repo) {
            const t = Date.parse(row.ts);
            const at = Number.isNaN(t) ? "" : new Date(t).toISOString();
            if (at > (out.get(row.repo) ?? "")) out.set(row.repo, at);
          }
        } catch {
          // allow-failopen: a half-written or non-JSON log line is skipped
        }
      }
      return out;
    },
  };
}
export type Routines = ReturnType<typeof createRoutines>;
