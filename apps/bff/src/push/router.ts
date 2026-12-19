import type { Event, PushPayload } from "@founderos/contract";
import type { Adapter } from "../adapters/types.js";
import type { PushSender } from "./sender.js";
import type { SubscriptionStore } from "./subscribe.js";
import { createJsonFile } from "./store.js";
import type { TelegramRunner } from "./telegram.js";

export const BATCH_MS = 10 * 60_000;
/**
 * A pending decision waits at most this long behind the last push. Worst case from the row appearing in `tracker needs`:
 * 30 s adapter poll + 3 min window + 60 s router tick = 4.5 min, under the 5 min promise. CI red keeps BATCH_MS.
 */
export const DECISION_BATCH_MS = 3 * 60_000;
export const FALLBACK_MS = 30 * 60_000;

type Kind = "decision" | "ci";
/** One row per event id, on disk. An id with a row is never queued again, so a restart resends nothing. */
type Row = { key?: string; kind: Kind; text: string; url: string; queuedAt: number; pushedAt?: number; openedAt?: number; telegramAt?: number; clearedAt?: number };
type Log = { rows: Record<string, Row>; lastPushAt?: number };

export type PushRouter = {
  /** Queue an event if its id is new. Returns false for a repeat or an event that is not pushed. */
  ingest(event: Event): boolean;
  /** Send the due digest push and the due Telegram fallback. Called on a timer and by tests. */
  tick(now?: number): Promise<void>;
  /** The founder tapped a push: these events need no Telegram fallback. */
  opened(ids: string[], now?: number): void;
  /** Listen to the adapter and tick every minute. Returns stop. */
  start(adapter: Adapter): () => void;
  flush(): Promise<void>;
};

export type RouterOptions = {
  sender?: PushSender;
  subs: SubscriptionStore;
  telegram: TelegramRunner;
  /** Where the sent-event log lives; undefined keeps it in memory. */
  file?: string;
  now?: () => number;
  batchMs?: number;
  decisionBatchMs?: number;
  fallbackMs?: number;
  /** Public https address of the app (APP_BASE_URL); lets the Telegram fallback carry a tappable link. */
  appBaseUrl?: string;
};

/** Where the Telegram fallback sends him: a full link, or words that Telegram will not read as a bot command. */
export function openText(url: string, appBaseUrl?: string): string {
  if (!url.startsWith("/")) return `Open ${url}`;
  if (appBaseUrl) return `Open ${appBaseUrl.replace(/\/+$/, "")}${url}`;
  return url === "/decide" ? "Open the FounderOS app, Decide tab" : "Open the FounderOS app";
}

const ciKey = (project: string, workflow: string, branch: string) => `ci:${project}:wf:${workflow}:${branch}`;

function describe(event: Event): { id: string; row: Omit<Row, "queuedAt"> } | undefined {
  if (event.type === "decision.new") {
    const d = event.decision;
    return { id: `decision:${d.id}`, row: { kind: "decision", text: `${d.projectId}: ${d.title}`, url: "/decide" } };
  }
  if (event.type === "ci.red") {
    const { pr, run } = event;
    // One alert per workflow and branch while it stays red; a green event (see ingest) re-arms it.
    if (event.runId !== undefined && run && event.workflow && event.branch) {
      const key = ciKey(event.projectId, event.workflow, event.branch);
      return { id: key, row: { key, kind: "ci", text: `CI red in ${event.projectId}: ${event.workflow} on ${event.branch}`, url: run.url } };
    }
    if (event.runId !== undefined && run) return { id: `ci:${event.projectId}:run:${event.runId}`, row: { kind: "ci", text: `CI red: ${run.title}`, url: run.url } };
    if (!pr) return undefined;
    return { id: `ci:${event.projectId}:${pr.number}`, row: { kind: "ci", text: `CI red on #${pr.number} ${pr.title}`, url: pr.url } };
  }
  return undefined;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** One line for any number of events: "2 decisions waiting, CI red on #7 Fix login". */
export function digest(entries: [string, Row][]): PushPayload {
  const decisions = entries.filter(([, r]) => r.kind === "decision");
  const ci = entries.filter(([, r]) => r.kind === "ci");
  const parts: string[] = [];
  if (decisions.length === 1) parts.push(`Decision waiting: ${decisions[0]![1].text}`);
  else if (decisions.length > 1) parts.push(`${plural(decisions.length, "decision", "decisions")} waiting`);
  if (ci.length === 1) parts.push(ci[0]![1].text);
  else if (ci.length > 1) parts.push(`CI red in ${ci.length} workflows`);
  // A decision opens Decide; red CI alone opens the PR when there is exactly one.
  const url = decisions.length > 0 ? "/decide" : ci.length === 1 ? ci[0]![1].url : "/decide";
  return { title: "FounderOS", body: parts.join(", "), url, ids: entries.map(([id]) => id) };
}

/** The Telegram fallback: decisions keep the summary and link; each CI row is its own line with its text and run link. */
export function fallbackText(entries: [string, Row][], appBaseUrl?: string): string {
  const ci = entries.filter(([, r]) => r.kind === "ci");
  const decisions = entries.filter(([, r]) => r.kind === "decision");
  const note = "(push not opened in 30 min)";
  if (ci.length === 0 || (ci.length === 1 && decisions.length === 0)) {
    const p = digest(entries);
    return `${p.body} ${note}. ${openText(p.url, appBaseUrl)}`;
  }
  const lines: string[] = [];
  if (decisions.length > 0) {
    const p = digest(decisions);
    lines.push(`${p.body} ${note}. ${openText(p.url, appBaseUrl)}`);
  }
  lines.push(`${plural(ci.length, "CI alert", "CI alerts")} ${note}:`);
  for (const [, r] of ci) lines.push(`${r.text} ${r.url}`);
  return lines.join("\n");
}

export function createPushRouter(opts: RouterOptions): PushRouter {
  const now = opts.now ?? Date.now;
  const batchMs = opts.batchMs ?? BATCH_MS;
  const decisionBatchMs = opts.decisionBatchMs ?? DECISION_BATCH_MS;
  const fallbackMs = opts.fallbackMs ?? FALLBACK_MS;
  const file = createJsonFile<Log>(opts.file, () => ({ rows: {} }), "push-log");
  let busy: Promise<void> = Promise.resolve();

  const save = (log: Log) => file.set({ ...log });

  async function run(at: number): Promise<void> {
    const log = file.get();
    const rows = Object.entries(log.rows);
    const pending = rows.filter(([, r]) => r.pushedAt === undefined && r.clearedAt === undefined);
    const window = pending.some(([, r]) => r.kind === "decision") ? decisionBatchMs : batchMs;
    if (pending.length > 0 && (log.lastPushAt === undefined || at - log.lastPushAt >= window)) {
      const payload = digest(pending);
      let delivered = false;
      if (opts.sender) {
        for (const sub of opts.subs.list()) {
          try {
            if ((await opts.sender(sub, payload)) === "gone") opts.subs.remove(sub.endpoint);
            else delivered = true;
          } catch (err) {
            // allow-failopen: one bad subscription must not stop the others; the Telegram fallback still covers the event
            console.error(`push: send failed: ${String(err)}`);
          }
        }
      }
      // Mark pushed even when nothing was delivered (push off, no subscriber), so the 30 minute Telegram clock starts.
      // A row can be cleared or replaced while a send is awaited (ci.green, then a new red); only mark the row we sent.
      for (const [id, row] of pending) if (log.rows[id] === row && row.clearedAt === undefined) row.pushedAt = at;
      if (delivered) log.lastPushAt = at;
      save(log);
    }
    const overdue = Object.entries(file.get().rows).filter(
      ([, r]) => r.clearedAt === undefined && r.pushedAt !== undefined && r.openedAt === undefined && r.telegramAt === undefined && at - r.pushedAt >= fallbackMs,
    );
    if (overdue.length > 0) {
      try {
        await opts.telegram(fallbackText(overdue, opts.appBaseUrl));
        for (const [id, sentRow] of overdue) {
          const row = file.get().rows[id];
          if (row === sentRow) row.telegramAt = at; // once per event; a row cleared or replaced meanwhile is left alone
        }
        save(file.get());
      } catch (err) {
        // allow-failopen: the row stays unsent, so the next tick retries the Telegram message
        console.error(`push: telegram failed: ${String(err)}`);
      }
    }
  }

  return {
    ingest(event) {
      const log = file.get();
      if (event.type === "ci.green") {
        const key = ciKey(event.projectId, event.workflow, event.branch);
        const row = log.rows[key];
        if (row && row.clearedAt === undefined) {
          row.clearedAt = now(); // kept, not deleted, so the log shows the workflow went green
          save(log);
        }
        return false;
      }
      const d = describe(event);
      if (!d) return false;
      const old = log.rows[d.id];
      if (old && old.clearedAt === undefined) return false; // still red: a repeat; a cleared row is replaced below
      log.rows[d.id] = { ...d.row, queuedAt: now() };
      save(log);
      return true;
    },
    tick(at = now()) {
      busy = busy.then(() => run(at));
      return busy;
    },
    opened(ids, at = now()) {
      const log = file.get();
      for (const id of ids) if (log.rows[id]) log.rows[id]!.openedAt ??= at;
      save(log);
    },
    start(adapter) {
      const unsubscribe = adapter.subscribe((e) => {
        if (this.ingest(e)) void this.tick();
      });
      const timer = setInterval(() => void this.tick(), 60_000);
      timer.unref();
      return () => {
        unsubscribe();
        clearInterval(timer);
      };
    },
    flush: file.flush,
  };
}
