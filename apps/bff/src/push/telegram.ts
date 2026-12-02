import { execFile } from "node:child_process";

/** Sends one plain-text message to the founder. Injectable so tests never run claude-notify. */
export type TelegramRunner = (text: string) => Promise<void>;

export const claudeNotify: TelegramRunner = (text) =>
  new Promise((resolve, reject) => {
    execFile("claude-notify", [text], { timeout: 30_000 }, (err) => (err ? reject(err) : resolve()));
  });
