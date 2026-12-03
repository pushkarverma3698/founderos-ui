import { execFile } from "node:child_process";

/** Runs a program with an argument array. Never a shell string. A failure carries its stdout and stderr (gh puts the HTTP status there). */
export type Exec = (file: string, args: readonly string[], opts?: { timeoutMs?: number }) => Promise<string>;

export const realExec: Exec = (file, args, opts) =>
  new Promise((resolve, reject) => {
    execFile(file, [...args], { maxBuffer: 16 << 20, timeout: opts?.timeoutMs ?? 30_000 }, (err, stdout, stderr) => (err ? reject(Object.assign(err, { stdout, stderr })) : resolve(stdout)));
  });

/** Logs each key once, so a missing systemctl on a Mac says so a single time. */
export function createLogOnce(log: (msg: string) => void = console.warn): (key: string, msg: string) => void {
  const seen = new Set<string>();
  return (key, msg) => {
    if (seen.has(key)) return;
    seen.add(key);
    log(msg);
  };
}
export type LogOnce = ReturnType<typeof createLogOnce>;
