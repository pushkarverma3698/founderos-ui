import { readFileSync } from "node:fs";
import type { Exec } from "./exec.js";

const fx = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

/** Replays recorded shapes with invented values. Anything that is not a read is recorded in `writes`, never run. */
export function createFakeExec(opts: { journal?: string } = {}): { exec: Exec; writes: string[][]; calls: string[][] } {
  const writes: string[][] = [];
  const calls: string[][] = [];
  const unblocked = new Set<string>();
  const started = new Set<string>();
  let nextId = 21;
  const exec: Exec = async (file, args) => {
    const call = [file, ...args];
    calls.push(call);
    const key = call.join(" ");
    // A write unblocks the row, as the real tracker would, so the next read no longer lists it.
    const open = (project: string, task: string): boolean => !unblocked.has(`${project} ${task}`);
    if (file === "journalctl") return opts.journal ?? "";
    if (key === "tracker needs --json") {
      const lines: unknown = JSON.parse(fx("needs.json"));
      return JSON.stringify((Array.isArray(lines) ? lines : []).filter((l) => typeof l !== "string" || ![...unblocked].some((u) => l.startsWith(`${u} |`))));
    }
    if (key === "tracker projects --json") return fx("projects.json");
    if (file === "tracker" && args[0] === "list" && (args[2] === "lantern" || args[2] === "harbor")) {
      const rows: unknown = JSON.parse(fx(`list-${args[2]}.json`));
      const project = args[2];
      return JSON.stringify((Array.isArray(rows) ? rows : []).map((r: Record<string, string>) => (open(project, r.task ?? "") ? r : { ...r, status: "Not started" })));
    }
    if (file === "tracker" && args[0] === "unblock") {
      writes.push(call);
      unblocked.add(`${args[3]} ${args[1]}`);
      return "";
    }
    if (file === "tracker" && args[0] === "add") {
      writes.push(call);
      const title = args[args.indexOf("--") + 1] ?? "";
      return `added T-${nextId++}: ${title}\nhttps://example.invalid/trackers/${args[2]}.csv\n`;
    }
    if (file === "sudo") {
      writes.push(call);
      started.add(args[args.length - 1] ?? "");
      return "";
    }
    if (file === "systemctl" && args[0] === "show" && started.has(args[1] ?? "")) return "ActiveState=active\n";
    if (file === "gh" && args[1]?.includes("/check-runs")) return fx(args[1].includes("lantern") ? "check-runs-green.json" : "check-runs-red.json");
    if (file === "gh" && args[1]?.includes("/actions/runs?")) return args[1].includes("lantern") && args[1].includes("branch=beta") ? fx("actions-runs.json") : '{"workflow_runs":[]}';
    if (file === "gh" && args[1]?.includes("/pulls?state=open")) return args[1].includes("lantern") ? fx("pulls-open.json") : "[]";
    if (file === "gh" && args[1]?.includes("/pulls?")) return args[1].includes("lantern") ? fx("pulls.json") : "[]";
    if (file === "systemctl" && args[1]?.includes("claude-routine@lantern")) return fx("systemctl-lantern.txt");
    if (file === "systemctl") return fx("systemctl-harbor.txt");
    throw new Error(`fake exec: unexpected ${key}`);
  };
  return { exec, writes, calls };
}
