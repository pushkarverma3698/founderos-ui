import { readFile, stat } from "node:fs/promises";
import type { LogOnce } from "./exec.js";

export type DeployedFile = { text: string; mtimeMs: number };
export type ReadDeployed = (path: string) => Promise<DeployedFile>;
export type Deployed = { sha: string; at: string };

/** Repos whose prod is installed by a VPS timer that writes the deployed sha to a file. Read only, never written. */
export const DEFAULT_DEPLOYED_FILES: Readonly<Record<string, string>> = { "pushkarverma3698/founderos-ui": "/opt/founderos-ui/.deployed" };

/** `DEPLOYED_FILES="owner/repo=/path,owner/repo2=/path2"` adds to or overrides the default map. */
export function deployedFiles(env: string | undefined = process.env.DEPLOYED_FILES): Record<string, string> {
  const out: Record<string, string> = { ...DEFAULT_DEPLOYED_FILES };
  for (const part of (env ?? "").split(",")) {
    const i = part.indexOf("=");
    if (i > 0 && i < part.length - 1) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

export const realReadDeployed: ReadDeployed = async (path) => ({ text: await readFile(path, "utf8"), mtimeMs: (await stat(path)).mtimeMs });

/** The sha the timer last installed and when, or null when the repo has no such file or it cannot be read (the caller then asks deploy.yml). */
export function createDeployed(read: ReadDeployed, logOnce: LogOnce, files: Record<string, string> = deployedFiles()) {
  return async (repo: string): Promise<Deployed | null> => {
    const path = files[repo];
    if (!path) return null;
    try {
      const { text, mtimeMs } = await read(path);
      const sha = text.trim();
      if (!/^[0-9a-f]{40}$/.test(sha)) return null;
      return { sha, at: new Date(mtimeMs).toISOString() };
    } catch (err) {
      // allow-failopen: a missing or unreadable file falls back to deploy.yml, so the line is no worse than before
      logOnce(`deployed:${repo}`, `deployed file ${path}: ${String(err)}`);
      return null;
    }
  };
}
