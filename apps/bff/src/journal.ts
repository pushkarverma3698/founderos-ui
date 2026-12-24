import { randomUUID } from "node:crypto";
import { JournalEntrySchema, type Channel, type CommandId, type JournalEntry } from "@founderos/contract";
import { HOLD_MS } from "./decisions.js";
import { createJsonFile } from "./push/store.js";

const KEEP = 500;

/** Per user, what ran ok (a choice, a park, a build). With a file it survives a restart; nothing leaves the BFF. */
export type JournalStore = {
  add(user: string, entry: JournalEntry): void;
  /** An undone decision never happened: drop the entry its action wrote (tracked by id), never an older one. */
  undo(user: string, decisionId: string): void;
  list(user: string): JournalEntry[];
  flush(): Promise<void>;
};

type ByUser = Record<string, JournalEntry[]>;

/** undoMs: how long an action can still be undone (the decision hold); after it, undo never drops that entry. */
export function createJournalStore(file?: string, opts: { undoMs?: number; now?: () => number } = {}): JournalStore {
  const undoMs = opts.undoMs ?? HOLD_MS;
  const now = opts.now ?? Date.now;
  const store = createJsonFile<ByUser>(file, () => ({}), "journal");
  /** user + decision -> the entry the latest action on it wrote, and until when its hold can be undone. */
  const wrote = new Map<string, { id: string; until: number }>();
  const loaded = store.get();
  if (loaded === null || typeof loaded !== "object" || Array.isArray(loaded) || !Object.values(loaded).every(Array.isArray)) {
    // allow-failopen: a corrupt journal file starts empty rather than stopping the BFF; the next write replaces it
    console.error("journal: file unreadable, starting empty");
    store.set({});
  }
  return {
    flush: () => store.flush(),
    add(user, entry) {
      // A replayed request (same Idempotency-Key) replaces its own entry, never adds a second. Another command on the decision keeps its entry.
      const rest = (store.get()[user] ?? []).filter((r) => entry.decisionId === undefined || r.decisionId !== entry.decisionId || r.command !== entry.command);
      for (const [k, w] of wrote) if (now() > w.until) wrote.delete(k);
      if (entry.decisionId !== undefined && entry.id !== undefined) wrote.set(`${user}\u0000${entry.decisionId}`, { id: entry.id, until: now() + undoMs });
      store.set({ ...store.get(), [user]: [...rest, entry].slice(-KEEP) });
    },
    undo(user, decisionId) {
      const slot = `${user}\u0000${decisionId}`;
      const w = wrote.get(slot);
      wrote.delete(slot);
      // Past its hold the action was committed: an undo now cancels a later hold that wrote no entry (e.g. /api/needs/auto), so keep this one.
      if (w === undefined || now() > w.until) return;
      store.set({ ...store.get(), [user]: (store.get()[user] ?? []).filter((r) => r.id !== w.id) });
    },
    list: (user) => store.get()[user] ?? [],
  };
}

const COUNTED: ReadonlySet<CommandId> = new Set(["take-default", "answer", "later", "done", "cant", "park", "build-now", "file-idea", "merge-pr"]);

/** Called once per command that ran ok. Reads and re-runs are not decisions, so they are not kept. */
export function record(journal: JournalStore, user: string, id: CommandId, channel: Channel, args: Record<string, unknown>, now: number): void {
  if (!COUNTED.has(id)) return;
  const decisionId = typeof args.decisionId === "string" ? args.decisionId : undefined;
  journal.add(user || "local", JournalEntrySchema.parse({ id: randomUUID(), command: id, ...(decisionId ? { decisionId } : {}), channel, outcome: "ok", at: new Date(now).toISOString() }));
}
