import { describe, expect, it } from "vitest";
import { toDecision } from "./decisions.js";

const NOW = Date.parse("2026-12-07T02:00:00Z");
const row = (blocker: string, notes = "") => ({ task: "T-9", title: "Title", status: "Blocked", asked: "2026-12-05T08:00Z", reversible: "yes", default: "", notes, blocker });

describe("toDecision placeholder filter (T-65)", () => {
  it("shows a real question that starts with 'needs the founder'", () => {
    const d = toDecision("orbit", row("needs founder: needs the founder to pick which region the export should use?"), NOW);
    expect(d?.question).toBe("needs the founder to pick which region the export should use?");
  });

  it("shows a real question that mentions 'answer with tracker unblock' mid-sentence", () => {
    const q = "Should the agent answer with tracker unblock or leave the row blocked when the default is unsafe?";
    expect(toDecision("orbit", row(`needs founder: ${q}`), NOW)?.question).toBe(q);
  });

  it("shows a real question written after the generated prefix (T-70)", () => {
    const after = [
      "waits on a decision (the vendor) - should we pay Bob? (yes/no)",
      "waits on a decision ('x'); answer with tracker unblock T-2 --note 'a' or which region 'b'",
    ];
    for (const q of after) expect(toDecision("orbit", row(`needs founder: ${q}`), NOW)?.question).toBe(q);
  });

  it("still hides the generated placeholders", () => {
    const gen = [
      "needs founder: waits on a decision",
      "needs founder: waits on a decision ('Needs his'); answer with tracker unblock T-2 --note '<what done looks like>'",
      "needs founder: waits on a decision (\"it's his\"); answer with tracker unblock T-2 --note '<what done looks like>'",
      "needs founder: no acceptance criteria; answer with tracker unblock T-2 --note '<what done looks like>'",
    ];
    for (const b of gen) expect(toDecision("orbit", row(b), NOW)).toBeUndefined();
  });
});
