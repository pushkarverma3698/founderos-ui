/** An answer waiting for signal. `key` is its Idempotency-Key: a resend never answers twice. */
export type QueuedAction = { key: string; id: string; path: string; body?: unknown; at: number };

export interface Store {
  all(): Promise<QueuedAction[]>; // oldest first
  add(a: QueuedAction): Promise<void>;
  remove(key: string): Promise<void>;
}

/** A fetch that never reached the server (no signal, tunnel). Anything the server answered is an HTTP status instead. */
export class OfflineError extends Error {}

export function newKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * The offline answer queue. Writes wait here, in order; reads come from the service worker cache.
 * `send` resolves with the HTTP status or throws OfflineError. 2xx and 4xx drop the item (a 409 means the server
 * already has it or it is gone); 5xx and no signal keep it and stop, so order is never skipped.
 */
export function createQueue(store: Store, send: (a: QueuedAction) => Promise<number>) {
  let running: Promise<number> | undefined;

  async function drain(): Promise<number> {
    let sent = 0;
    for (const a of await store.all()) {
      let status: number;
      try {
        status = await send(a);
      } catch (err) {
        if (err instanceof OfflineError) return sent;
        throw err;
      }
      if (status >= 500) return sent;
      await store.remove(a.key);
      if (status < 400) sent += 1;
    }
    return sent;
  }

  return {
    pending: () => store.all(),
    enqueue: (a: QueuedAction) => store.add(a),
    /** Sends everything queued, oldest first. Calls overlap safely: a second one waits for the first. Returns how many were accepted. */
    flush(): Promise<number> {
      running ??= drain().finally(() => {
        running = undefined;
      });
      return running;
    },
  };
}

const DB = "founderos-offline";
const OS = "answers";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(OS, { keyPath: "seq", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

type Row = QueuedAction & { seq: number };

/** IndexedDB store. `seq` is the autoincrement order, so the queue survives a closed tab and a restart. */
export function idbStore(): Store {
  const run = async <T>(mode: IDBTransactionMode, fn: (os: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    try {
      return await done(fn(db.transaction(OS, mode).objectStore(OS)));
    } finally {
      db.close();
    }
  };
  return {
    all: async () => ((await run("readonly", (os) => os.getAll())) as Row[]).sort((a, b) => a.seq - b.seq),
    add: async (a) => void (await run("readwrite", (os) => os.add(a))),
    remove: async (key) => {
      const row = ((await run("readonly", (os) => os.getAll())) as Row[]).find((r) => r.key === key);
      if (row) await run("readwrite", (os) => os.delete(row.seq));
    },
  };
}
