import { StartupBoardFileSchema, StartupBoardRowSchema, type Startup, type StartupBoardFile, type StartupList } from "@founderos/contract";
import type { LogOnce } from "./exec.js";
import type { ReadText } from "./routines.js";

/** Written by FounderOS on this host (founderos-jobs:T-143). */
export const BOARD_FILE = "/opt/founderos-data/linkedin-growth/startups-board.json";
/**
 * FounderOS rewrites the file every 10 minutes: the "funded-board" job in its
 * src/jobs/scheduler.ts (FounderOS #1626). The daily digest and taps also write it.
 * Past this age he is told the list is old.
 */
export const STALE_MS = 3 * 60 * 60_000;

const empty = (note: string): StartupList => ({ generatedAt: null, startups: [], note });

/** Reads the board file. A missing or broken file is an empty list with the reason; one bad row is dropped and counted. */
export function createStartups(readText: ReadText, logOnce: LogOnce, now: () => number, path: string = BOARD_FILE): () => Promise<StartupList> {
  return async () => {
    let text: string;
    try {
      text = await readText(path);
    } catch (err) {
      // allow-failopen: no file yet is a normal state on a new host; the note says so on the screen
      logOnce("startups:read", `startups board ${path}: ${String(err)}`);
      return empty("FounderOS has not written the startup list yet.");
    }
    let file: StartupBoardFile;
    try {
      file = StartupBoardFileSchema.parse(JSON.parse(text));
    } catch (err) {
      // allow-failopen: a broken file must not take the app down; the note says so on the screen
      logOnce("startups:parse", `startups board ${path}: ${String(err).slice(0, 300)}`);
      return empty("The startup list from FounderOS could not be read.");
    }
    const startups: Startup[] = [];
    for (const row of file.startups) {
      const ok = StartupBoardRowSchema.safeParse(row);
      if (ok.success) startups.push(ok.data);
      else logOnce("startups:row", `startups board row dropped: ${ok.error.message.slice(0, 300)}`);
    }
    const dropped = file.startups.length - startups.length;
    const notes = [
      dropped > 0 ? `${dropped} ${dropped === 1 ? "startup" : "startups"} could not be read.` : "",
      now() - Date.parse(file.generated_at) > STALE_MS ? "FounderOS has not refreshed this list for more than 3 hours." : "",
    ].filter(Boolean);
    return { generatedAt: file.generated_at, startups, ...(notes.length ? { note: notes.join(" ") } : {}) };
  };
}
