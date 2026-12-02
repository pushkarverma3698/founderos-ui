import { DriveSummarySchema } from "@founderos/contract";
import { url } from "../../base.js";
import { speak } from "../../voice/speak.js";

/** The fetch gets this long; past it the drive ends in silence rather than late. */
export const SUMMARY_MS = 3000;

/** What was decided since the drive page opened, from the BFF. undefined when it cannot be had: never guess a sentence. */
export async function fetchSummary(since: string, timeoutMs = SUMMARY_MS): Promise<string | undefined> {
  try {
    const res = await fetch(url(`/api/drive/summary?since=${encodeURIComponent(since)}`), { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return undefined;
    return DriveSummarySchema.parse(await res.json()).text;
  } catch {
    // allow-failopen: no summary means End drive just ends; saying nothing is better than saying something wrong
    return undefined;
  }
}

/** End drive: say the one sentence, then leave. A second call while the first runs does nothing, so it is said once. */
export function createEnder(since: string, leave: () => void, say: (t: string) => Promise<void> = speak): () => Promise<void> {
  let ending: Promise<void> | undefined;
  return () =>
    (ending ??= (async () => {
      const text = await fetchSummary(since);
      if (text) await say(text);
      leave();
    })());
}
