import { spawn } from "node:child_process";
import type { Exec } from "../adapters/live/exec.js";
import { buildPrompt, claudeArgs } from "./flags.js";
import { parseEnvelope } from "./reply.js";
import { LOGIN_SAY, NOTIFY_EVERY_MS, parseRefusal } from "./refusal.js";
import type { AskFn } from "./types.js";

export const ASK_TIMEOUT_MS = 60_000;
export const TOO_SLOW = "I couldn't get that in time.";
export const FAILED = "I couldn't answer that right now.";
export const STARTED = "Started, I'll tell you when done.";

/** Starts a detached program and calls `done` with its stdout when it ends. Injectable so tests start nothing. */
export type Launch = (file: string, args: readonly string[], done: (stdout: string) => void) => void;
/** Tells the founder something unprompted (Telegram). */
export type Notify = (text: string) => Promise<void>;

export const realLaunch: Launch = (file, args, done) => {
  const child = spawn(file, [...args], { detached: true, stdio: ["ignore", "pipe", "ignore"] });
  let out = "";
  child.stdout.on("data", (b: Buffer) => (out += b.toString()));
  child.on("error", () => done(""));
  child.on("close", () => done(out));
  child.unref();
};

/**
 * The claude CLI installs itself into ~/.local/bin, which systemd's PATH does not include, so a bare "claude" fails at spawn on
 * the VPS. CLAUDE_BIN wins, then the user's install, then PATH.
 */
export function claudeBin(env: Record<string, string | undefined>, exists: (path: string) => boolean): string {
  if (env.CLAUDE_BIN) return env.CLAUDE_BIN;
  const local = env.HOME ? `${env.HOME}/.local/bin/claude` : undefined;
  return local && exists(local) ? local : "claude";
}

export type ClaudeAskDeps = { exec: Exec; launch: Launch; notify: Notify; timeoutMs?: number; bin?: string; now?: () => number };

/**
 * Runs `claude -p` with the locked-down flags. The reply is a structured `{say, confirm?, background?}`.
 * `background` work runs in a second detached session with the same flags; its summary goes to the founder when it ends.
 * A slow or failed run becomes a friendly line, never an error: the orb must always have something to say.
 */
export function createClaudeAsk(deps: ClaudeAskDeps): AskFn {
  const bin = deps.bin ?? "claude";
  const now = deps.now ?? Date.now;
  let lastNotified = -Infinity;
  return async ({ text, history, waitingOn, githubNote }) => {
    let stdout: string;
    try {
      stdout = await deps.exec(bin, claudeArgs(buildPrompt(text, history, waitingOn, githubNote)), { timeoutMs: deps.timeoutMs ?? ASK_TIMEOUT_MS });
    } catch (err) {
      // allow-failopen: a timeout or a crashed claude becomes a spoken apology; the orb never goes silent
      const refusal = (err as { killed?: boolean }).killed ? null : parseRefusal((err as { stdout?: unknown }).stdout);
      if (refusal) {
        console.error(`ask: claude login refused (${refusal.status}): ${refusal.reason}`);
        if (now() - lastNotified >= NOTIFY_EVERY_MS) {
          lastNotified = now();
          deps.notify(`The app's Claude login is refused: ${refusal.reason}`).catch((e: unknown) => {
            // allow-failopen: a failed Telegram note must not crash the BFF
            console.error(`ask: could not tell the founder: ${String(e)}`);
          });
        }
        return { say: LOGIN_SAY };
      }
      console.error(`ask: claude failed: ${String((err as Error).message ?? err).split("\n")[0]}`);
      return { say: (err as { killed?: boolean }).killed ? TOO_SLOW : FAILED };
    }
    const reply = parseEnvelope(stdout);
    if (!reply) {
      console.error(`ask: claude reply did not parse: ${stdout.slice(0, 200)}`);
      return { say: FAILED };
    }
    if (reply.background) {
      const task = reply.background;
      const prompt = `${buildPrompt(task, [])}\n\nDo this now. When finished, say in one sentence what you did or found.`;
      deps.launch(bin, claudeArgs(prompt), (out) => {
        const done = parseEnvelope(out)?.say || "The background task ended without a result.";
        deps.notify(`Background task done: ${done}`).catch((err: unknown) => {
          // allow-failopen: a failed Telegram note must not crash the BFF; the founder can still ask again
          console.error(`ask: could not tell the founder: ${String(err)}`);
        });
      });
      return { ...reply, say: reply.say || STARTED };
    }
    return reply;
  };
}
