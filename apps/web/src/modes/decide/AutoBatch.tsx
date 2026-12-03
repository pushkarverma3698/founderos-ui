import { useEffect, useRef, useState } from "react";
import { AutoResultSchema, spokenAuto, type Need } from "@founderos/contract";
import { url } from "../../base.js";

export const AUTO_HOLD_MS = 10_000;

/**
 * Reversible decisions with a default: the assistant takes them itself. One line, "I'll do these N", and a Hold button.
 * If he does nothing for 10 s it posts the batch; the BFF still holds each one for its own 10 s undo, as in Decide.
 * Hold (or saying "stop") turns them back into ordinary cards in the queue.
 */
export function AutoBatch({ auto, onHold, onDone }: { auto: readonly Need[]; onHold: () => void; onDone: () => void }) {
  const ids = auto.map((n) => n.id).join(",");
  const [left, setLeft] = useState(AUTO_HOLD_MS / 1000);
  const [said, setSaid] = useState<string>();
  const sent = useRef("");

  useEffect(() => {
    if (!ids) return;
    setSaid(undefined);
    const at = Date.now() + AUTO_HOLD_MS;
    setLeft(AUTO_HOLD_MS / 1000);
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((at - Date.now()) / 1000));
      setLeft(s);
      if (s > 0 || sent.current === ids) return;
      sent.current = ids;
      clearInterval(t);
      void fetch(url("/api/needs/auto"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: ids.split(",") }) })
        .then((r) => r.json())
        .then((body) => {
          const r = AutoResultSchema.safeParse(body);
          setSaid(r.success ? `Took ${r.data.done.length} default${r.data.done.length === 1 ? "" : "s"}.${r.data.skipped.length ? ` ${r.data.skipped.length} left for you.` : ""}` : "That didn't go through.");
          onDone();
        })
        .catch(() => setSaid("No signal: nothing was taken. It will offer again."));
    }, 250);
    return () => clearInterval(t);
  }, [ids, onDone]);

  if (said) return <p className="home__detail decide__auto" data-testid="auto-done" role="status">{said}</p>;
  if (auto.length === 0) return null;
  return (
    <div className="decide__auto" data-testid="auto-batch" role="status">
      <span>{spokenAuto(auto)}</span>
      <button type="button" data-testid="auto-hold" onClick={onHold}>Hold · {left}s</button>
    </div>
  );
}
