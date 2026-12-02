import { describe, expect, it } from "vitest";
import { addTurn, emptyThread, historyOf, THREAD_IDLE_MS } from "./thread.js";

describe("thread", () => {
  it("keeps the last six turns", () => {
    let t = emptyThread;
    for (let i = 0; i < 9; i++) t = addTurn(t, { role: i % 2 ? "assistant" : "user", text: `t${i}` }, 1000 + i);
    expect(t.turns.map((x) => x.text)).toEqual(["t3", "t4", "t5", "t6", "t7", "t8"]);
    expect(historyOf(t, 2000)).toHaveLength(6);
  });
  it("forgets everything after 10 minutes idle", () => {
    const t = addTurn(emptyThread, { role: "user", text: "hi" }, 1000);
    expect(historyOf(t, 1000 + THREAD_IDLE_MS)).toHaveLength(1);
    expect(historyOf(t, 1001 + THREAD_IDLE_MS)).toEqual([]);
    const next = addTurn(t, { role: "user", text: "again" }, 1001 + THREAD_IDLE_MS);
    expect(next.turns.map((x) => x.text)).toEqual(["again"]);
  });
});
