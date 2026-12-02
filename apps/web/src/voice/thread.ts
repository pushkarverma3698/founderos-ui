import { ASK_HISTORY_TURNS, type AskTurn } from "@founderos/contract";

/** The talk is forgotten after this long without a word. */
export const THREAD_IDLE_MS = 10 * 60_000;

export type Thread = { turns: AskTurn[]; lastAt: number };
export const emptyThread: Thread = { turns: [], lastAt: 0 };

/** Adds a turn. A thread idle for 10 minutes starts over first. Only the last six turns are kept. */
export function addTurn(thread: Thread, turn: AskTurn, now: number): Thread {
  const live = historyOf(thread, now);
  return { turns: [...live, turn].slice(-ASK_HISTORY_TURNS), lastAt: now };
}

/** What to send as context: the live turns, or none once the thread has gone idle. */
export function historyOf(thread: Thread, now: number): AskTurn[] {
  return thread.turns.length > 0 && now - thread.lastAt <= THREAD_IDLE_MS ? thread.turns.slice(-ASK_HISTORY_TURNS) : [];
}
