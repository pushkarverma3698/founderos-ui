import type { Decision, DecisionActionResult } from "@founderos/contract";
import { hasDefault } from "./decision-default.js";
import type { Adapter, DecisionAction } from "./adapters/types.js";

export const HOLD_MS = 10_000;
const MAX_REPLAYS = 1000;
export const SNOOZE_MS = 4 * 60 * 60_000;

type HeldAction = DecisionAction | { kind: "later" };
type Held = { action: HeldAction; timer: ReturnType<typeof setTimeout>; commitAt: number; writing?: boolean };
export type ActionOutcome =
  | { ok: true; result: DecisionActionResult; /** a cached Idempotency-Key answer: nothing new was held */ replay?: true }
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
  // Idempotency-Key replays: the first outcome per (decision, key). Bounded, oldest out first.
  const replays = new Map<string, Promise<ActionOutcome>>();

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
    // Keep the hold while the write runs: the row still reads waiting, and a second action must get 409.
    h.writing = true;
    try {
      if (h.action.kind === "later") snoozedUntil.set(id, now() + snoozeMs);
      else await adapter.applyDecision(id, h.action);
    } catch (err) {
      // allow-failopen: a failed write leaves the decision waiting, so it shows up again; logging is all that is left to do
      console.error(`decision ${id}: ${String(err)}`);
    } finally {
      held.delete(id);
    }
  }

  /** Runs an action once per Idempotency-Key. A retry (the phone resent it after a tunnel) gets the first outcome and writes nothing. */
  function act(id: string, action: HeldAction, key?: string): Promise<ActionOutcome> {
    if (!key) return run(id, action);
    const slot = `${id}\u0000${key}`;
    const seen = replays.get(slot);
    if (seen) return seen.then((o) => (o.ok ? { ...o, replay: true as const } : o));
    const first = run(id, action);
    replays.set(slot, first);
    if (replays.size > MAX_REPLAYS) replays.delete(replays.keys().next().value as string);
    return first;
  }

  async function run(id: string, action: HeldAction): Promise<ActionOutcome> {
    // Before the await too: a write may settle while list() is out, and its stale row would still read waiting.
    if (held.has(id)) return { ok: false, status: 409, error: "decision is pending" };
    const d = (await list()).find((x) => x.id === id);
    if (!d) return { ok: false, status: 404, error: "no such decision" };
    if (d.status !== "waiting") return { ok: false, status: 409, error: `decision is ${d.status}` };
    if ((action.kind === "done" || action.kind === "cant") && d.kind !== "todo") return { ok: false, status: 409, error: "only a to-do can be done or declined" };
    if (action.kind === "default" && !hasDefault(d)) return { ok: false, status: 409, error: "decision has no default to take" };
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
    if (h.writing) return { ok: false, status: 409, error: "already being written, too late to undo" };
    clearTimeout(h.timer);
    held.delete(id);
    return { ok: true, result: { id, action: "undo", state: "cancelled" } };
  }

  return { list, act, undo };
}
export type DecisionService = ReturnType<typeof createDecisionService>;
