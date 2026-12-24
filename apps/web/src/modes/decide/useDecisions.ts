import { url } from "../../base.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { DecisionActionResultSchema, DecisionListSchema, type Decision } from "@founderos/contract";
import { queueOf } from "./describe.js";
import { OfflineError, createQueue, idbStore, newKey, type QueuedAction } from "../../offline/queue.js";

const REFRESH_MS = 15_000;
export type Choice = "default" | "answer" | "later" | "done" | "cant";
export type UndoState = { id: string; choice: Choice; commitAt: number };

/** One POST with its Idempotency-Key. Returns the status; throws OfflineError when the request never reached the server. */
async function sendAction(a: QueuedAction): Promise<{ status: number; json: unknown }> {
  let res: Response;
  try {
    res = await fetch(url(`/api/decisions/${a.id}/${a.path}`), {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": a.key },
      body: a.body === undefined ? undefined : JSON.stringify(a.body),
    });
  } catch {
    throw new OfflineError("no signal");
  }
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

const outbox = createQueue(idbStore(), async (a) => (await sendAction(a)).status);

/** The waiting decisions, oldest first, and the actions on them. The BFF holds each action for 10 s so Undo can cancel it. */
export function useDecisions(active: boolean) {
  const [queue, setQueue] = useState<Decision[] | null>(null);
  const [undo, setUndo] = useState<UndoState>();
  const [error, setError] = useState<string>();
  const [queued, setQueued] = useState<QueuedAction[]>([]);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const live = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const body: unknown = await (await fetch(url("/api/decisions"))).json();
      const parsed = DecisionListSchema.safeParse(body);
      if (live.current && parsed.success) setQueue(queueOf(parsed.data.decisions));
      setOffline(false);
    } catch {
      // allow-failopen: a missed refresh keeps the last queue; the next tick retries
    }
  }, []);

  /** Send what waited for signal, oldest first, then reload the list. */
  const flush = useCallback(async () => {
    try {
      if ((await outbox.flush()) > 0) await refresh();
      const left = await outbox.pending();
      setQueued(left);
    } catch {
      // allow-failopen: the queue stays on disk and the next online event or tick sends it
    }
  }, [refresh]);

  useEffect(() => {
    const on = () => {
      setOffline(false);
      void flush();
    };
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const timer = setInterval(() => void flush(), REFRESH_MS);
    void outbox.pending().then(setQueued, () => undefined); // allow-failopen: no IndexedDB means no queue, answers just need signal
    void flush();
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      clearInterval(timer);
    };
  }, [flush]);

  useEffect(() => {
    live.current = true;
    if (!active) return;
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => {
      live.current = false;
      clearInterval(timer);
    };
  }, [active, refresh]);

  const post = useCallback(async (id: string, path: string, body?: unknown, key?: string) => {
    const { status, json } = await sendAction({ key: key ?? newKey(), id, path, body, at: Date.now() });
    if (status >= 400) throw new Error(typeof json === "object" && json !== null && "error" in json ? String(json.error) : `request failed (${status})`);
    return DecisionActionResultSchema.parse(json);
  }, []);

  const choose = useCallback(
    async (id: string, choice: Choice, text?: string) => {
      setError(undefined);
      const action: QueuedAction = { key: newKey(), id, path: choice, body: choice === "answer" ? { text } : undefined, at: Date.now() };
      const hold = async () => {
        // No signal: keep it on this phone, in order, and send it on reconnect. The card leaves the list as "queued".
        await outbox.enqueue(action);
        setQueued(await outbox.pending());
      };
      try {
        if (!navigator.onLine) return await hold();
        const r = await post(id, action.path, action.body, action.key);
        setUndo({ id, choice, commitAt: r.commitAt ? Date.parse(r.commitAt) : Date.now() + 10_000 });
      } catch (err) {
        if (err instanceof OfflineError) return await hold();
        setError(err instanceof Error ? err.message : String(err));
      }
      await refresh();
    },
    [post, refresh],
  );

  const undoLast = useCallback(async () => {
    if (!undo) return;
    setUndo(undefined);
    try {
      await post(undo.id, "undo");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    await refresh();
  }, [post, refresh, undo]);

  const clearUndo = useCallback(() => setUndo(undefined), []);
  const hidden = new Set(queued.map((q) => q.id));
  const shown = queue && queue.filter((d) => !hidden.has(d.id));
  return { queue: shown ?? null, queued: queued.length, offline, undo, error, choose, undoLast, clearUndo };
}
