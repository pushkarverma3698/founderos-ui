import { z } from "zod";

export const MetricsSchema = z.object({
  /** Decisions asked and not yet answered. */
  waiting: z.number().int().nonnegative(),
  /** Median ms from asked to answered, over answers in the last 7 days. Null when there are none. */
  medianMs: z.number().nonnegative().nullable(),
  /** The same for the 7 days before that. */
  previousMedianMs: z.number().nonnegative().nullable(),
  /** medianMs - previousMedianMs; negative = faster. Null unless both weeks have answers. */
  changeMs: z.number().nullable(),
  answered: z.number().int().nonnegative(),
  /** One line for the Brief, e.g. "Median answer time 3h, down from 9h". */
  summary: z.string(),
});
export type Metrics = z.infer<typeof MetricsSchema>;

const UNITS: [string, number][] = [
  ["d", 86_400_000],
  ["h", 3_600_000],
  ["m", 60_000],
];

/** "3h 10m" with parts=2, "3h" with parts=1. Floors; under a minute is "<1m". */
export function formatDuration(ms: number, parts = 2): string {
  let rest = Math.max(0, ms);
  const out: string[] = [];
  for (const [label, size] of UNITS) {
    const n = Math.floor(rest / size);
    if (n > 0 || out.length > 0) {
      if (n > 0) out.push(`${n}${label}`);
      rest -= n * size;
    }
    if (out.length === parts) break;
  }
  return out.length > 0 ? out.join(" ") : "<1m";
}

/** The header text: "3 waiting, median 3h 10m". */
export function headerText(m: Pick<Metrics, "waiting" | "medianMs">): string {
  return `${m.waiting} waiting, median ${m.medianMs === null ? "–" : formatDuration(m.medianMs)}`;
}
