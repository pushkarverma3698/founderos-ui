import { mkdirSync, readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { formatDuration, type Decision, type Metrics } from "@founderos/contract";
import type { Adapter } from "./adapters/types.js";

const WEEK_MS = 7 * 24 * 60 * 60_000;
const KEEP_MS = 30 * 24 * 60 * 60_000;

/** Epoch ms. answeredAt is absent while the decision is waiting. */
export type DecisionTimes = { askedAt: number; answeredAt?: number };
export type TimesById = Record<string, DecisionTimes>;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

function summarise(median: number | null, previous: number | null): string {
  if (median === null) return "No decisions answered in the last 7 days";
  const now = formatDuration(median, 1);
  if (previous === null) return `Median answer time ${now}`;
  const before = formatDuration(previous, 1);
  if (now === before) return `Median answer time ${now}, same as the week before`;
  return `Median answer time ${now}, ${median < previous ? "down" : "up"} from ${before}`;
}

/** Waiting count, and median time to answer over (now-7d, now] against (now-14d, now-7d]. */
export function computeMetrics(times: TimesById, now: number): Metrics {
  const rows = Object.values(times);
  const durations = (from: number, to: number): number[] =>
    rows
      .filter((r) => r.answeredAt !== undefined && r.answeredAt > from && r.answeredAt <= to)
      .map((r) => Math.max(0, (r.answeredAt as number) - r.askedAt));
  const thisWeek = durations(now - WEEK_MS, now);
  const medianMs = median(thisWeek);
  const previousMedianMs = median(durations(now - 2 * WEEK_MS, now - WEEK_MS));
  return {
    waiting: rows.filter((r) => r.answeredAt === undefined).length,
    medianMs,
    previousMedianMs,
    changeMs: medianMs !== null && previousMedianMs !== null ? medianMs - previousMedianMs : null,
    answered: thisWeek.length,
    summary: summarise(medianMs, previousMedianMs),
  };
}

export type MetricsStore = {
  /** Records first sight of waiting decisions and the first poll where a known one is no longer waiting. */
  observe(list: Decision[]): void;
  /** The BFF applied an answer. */
  answered(id: string): void;
  snapshot(): TimesById;
  /** Resolves when pending writes have landed. */
  flush(): Promise<void>;
};

/** File is JSON `{ [decisionId]: { askedAt, answeredAt? } }`; with no file the store lives in memory. */
export function createMetricsStore(file?: string, now: () => number = Date.now): MetricsStore {
  let times: TimesById = {};
  if (file) {
    try {
      times = JSON.parse(readFileSync(file, "utf8")) as TimesById;
    } catch {
      // allow-failopen: a missing or unreadable file means no history yet; the next write replaces it
      times = {};
    }
  }
  let chain: Promise<void> = Promise.resolve();
  let counter = 0;

  function save(): void {
    if (!file) return;
    const cutoff = now() - KEEP_MS;
    for (const [id, t] of Object.entries(times)) if (t.answeredAt !== undefined && t.answeredAt < cutoff) delete times[id];
    const body = JSON.stringify(times, null, 2);
    const tmp = `${file}.${process.pid}.${counter++}.tmp`;
    chain = chain
      .then(async () => {
        mkdirSync(dirname(file), { recursive: true });
        await writeFile(tmp, body);
        await rename(tmp, file);
      })
      .catch((err) => {
        // allow-failopen: metrics are a side record; a failed write must not break decisions
        console.error(`metrics: ${String(err)}`);
      });
  }

  const setAnswered = (id: string, at: number): boolean => {
    const t = times[id];
    if (!t || t.answeredAt !== undefined) return false;
    t.answeredAt = at;
    return true;
  };

  return {
    observe(list) {
      let dirty = false;
      const t = now();
      const seen = new Set<string>();
      for (const d of list) {
        seen.add(d.id);
        if (d.status === "done") dirty = setAnswered(d.id, t) || dirty;
        else if (!times[d.id]) {
          const asked = Date.parse(d.askedAt);
          times[d.id] = { askedAt: Number.isNaN(asked) ? t : asked };
          dirty = true;
        }
      }
      // A decision that left the list was answered somewhere else.
      for (const id of Object.keys(times)) if (!seen.has(id)) dirty = setAnswered(id, t) || dirty;
      if (dirty) save();
    },
    answered(id) {
      if (setAnswered(id, now())) save();
    },
    snapshot: () => times,
    flush: () => chain,
  };
}

/** Wraps an adapter so every listing and applied answer is recorded. Other methods pass through untouched. */
export function withMetrics(adapter: Adapter, store: MetricsStore): Adapter {
  return new Proxy(adapter, {
    get(target, prop) {
      if (prop === "listDecisions") {
        return async () => {
          const list = await target.listDecisions();
          store.observe(list);
          return list;
        };
      }
      if (prop === "applyDecision") {
        return async (...args: Parameters<Adapter["applyDecision"]>) => {
          await target.applyDecision(...args);
          store.answered(args[0]);
        };
      }
      const value = Reflect.get(target, prop) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export const METRICS_POLL_MS = 30_000;

/** Feeds the store on a timer, so decisions are recorded whether or not the app is open. Returns stop. */
export function startMetricsPoll(adapter: Adapter, store: MetricsStore, everyMs: number = METRICS_POLL_MS): () => void {
  let busy = false;
  const poll = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      store.observe(await adapter.listDecisions());
    } catch (err) {
      // allow-failopen: metrics are a side record; a failed poll is retried on the next beat
      console.error(`metrics poll: ${String(err)}`);
    } finally {
      busy = false;
    }
  };
  void poll();
  const timer = setInterval(() => void poll(), everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
