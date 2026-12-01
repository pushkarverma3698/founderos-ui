import type { Decision, DecisionActionResult } from "@founderos/contract";
import type { Adapter, DecisionAction } from "./adapters/types.js";

export const HOLD_MS = 10_000;
export const SNOOZE_MS = 4 * 60 * 60_000;

type HeldAction = DecisionAction | { kind: "later" };
type Held = { action: HeldAction; timer: ReturnType<typeof setTimeout>; commitAt: number };
export type ActionOutcome =
  | { ok: true; result: DecisionActionResult }
  | { ok: false; status: 404 | 409; error: string };

/**
 * Holds every decision action for HOLD_MS before the adapter sees it, so /undo can cancel it.
 * Also owns "Later": a 4 h snooze that lives here and never reaches the tracker.
 */
export function createDecisionService(adapter: Adapter, opts: { holdMs?: number; snoozeMs?: number; now?: () => number } = {}) {
  const holdMs = opts.holdMs ?? HOLD_MS;
  const snoozeMs = opts.snoozeMs ?? SNOOZE_MS;
  const now = opts.now ?? Date.now;
  const held = new Map<string, Held>();
  const snoozedUntil = new Map<string, number>();

  async function list(): Promise<Decision[]> {
    return (await adapter.listDecisions()).map((d): Decision => {
      if (held.has(d.id)) return { ...d, status: "pending" };
      const until = snoozedUntil.get(d.id);
      if (until !== undefined && until > now() && d.status === "waiting") {
        return { ...d, status: "snoozed", snoozedUntil: new Date(until).toISOString() };
      }
      return d;
    });
  }

  async function commit(id: string, h: Held): Promise<void> {
    held.delete(id);
    try {
      if (h.action.kind === "later") snoozedUntil.set(id, now() + snoozeMs);
      else await adapter.applyDecision(id, h.action);
    } catch (err) {
      // allow-failopen: a failed write leaves the decision waiting, so it shows up again; logging is all that is left to do
      console.error(`decision ${id}: ${String(err)}`);
    }
  }

  async function act(id: string, action: HeldAction): Promise<ActionOutcome> {
    const d = (await list()).find((x) => x.id === id);
    if (!d) return { ok: false, status: 404, error: "no such decision" };
    if (d.status !== "waiting") return { ok: false, status: 409, error: `decision is ${d.status}` };
    // Re-check after the await: a double tap runs two act() calls through list() before either holds.
    if (held.has(id)) return { ok: false, status: 409, error: "decision is pending" };
    const commitAt = now() + holdMs;
    const entry: Held = { action, commitAt, timer: setTimeout(() => void commit(id, entry), holdMs) };
    held.set(id, entry);
    return { ok: true, result: { id, action: action.kind, state: "held", commitAt: new Date(commitAt).toISOString() } };
  }

  function undo(id: string): ActionOutcome {
    const h = held.get(id);
    if (!h) return { ok: false, status: 409, error: "nothing held for this decision" };
    clearTimeout(h.timer);
    held.delete(id);
    return { ok: true, result: { id, action: "undo", state: "cancelled" } };
  }

  return { list, act, undo };
}
export type DecisionService = ReturnType<typeof createDecisionService>;
