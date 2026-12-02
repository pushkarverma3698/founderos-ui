import { url } from "../../base.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { DecisionActionResultSchema, DecisionListSchema, type Decision } from "@founderos/contract";
import { queueOf } from "./describe.js";

const REFRESH_MS = 15_000;
export type Choice = "default" | "answer" | "later";
export type UndoState = { id: string; choice: Choice; commitAt: number };

/** The waiting decisions, oldest first, and the actions on them. The BFF holds each action for 10 s so Undo can cancel it. */
export function useDecisions(active: boolean) {
  const [queue, setQueue] = useState<Decision[] | null>(null);
  const [undo, setUndo] = useState<UndoState>();
  const [error, setError] = useState<string>();
  const live = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const body: unknown = await (await fetch(url("/api/decisions"))).json();
      const parsed = DecisionListSchema.safeParse(body);
      if (live.current && parsed.success) setQueue(queueOf(parsed.data.decisions));
    } catch {
      // allow-failopen: a missed refresh keeps the last queue; the next tick retries
    }
  }, []);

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

  const post = useCallback(async (id: string, path: string, body?: unknown) => {
    const res = await fetch(url(`/api/decisions/${id}/${path}`), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json: unknown = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof json === "object" && json !== null && "error" in json ? String(json.error) : `request failed (${res.status})`);
    return DecisionActionResultSchema.parse(json);
  }, []);

  const choose = useCallback(
    async (id: string, choice: Choice, text?: string) => {
      setError(undefined);
      try {
        const r = await post(id, choice, choice === "answer" ? { text } : undefined);
        setUndo({ id, choice, commitAt: r.commitAt ? Date.parse(r.commitAt) : Date.now() + 10_000 });
      } catch (err) {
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
  return { queue, undo, error, choose, undoLast, clearUndo };
}
