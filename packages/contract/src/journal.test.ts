import { describe, expect, it } from "vitest";
import { driveSummary, type JournalEntry } from "./journal.js";

const trip = { startedAt: "2026-12-02T08:00:00.000Z", endedAt: "2026-12-02T08:40:00.000Z" };
const e = (command: JournalEntry["command"], at: string, extra: Partial<JournalEntry> = {}): JournalEntry => ({ command, channel: "voice", outcome: "ok", at, ...extra });
const IN = "2026-12-02T08:10:00.000Z";

describe("driveSummary", () => {
  it("says so when nothing was decided, and ignores still-waiting", () => {
    expect(driveSummary([], trip, 4)).toBe("Nothing was decided on this drive.");
  });
  it("counts defaults inside answers, park, build and what is waiting", () => {
    const entries = [
      e("take-default", IN, { decisionId: "a" }),
      e("take-default", IN, { decisionId: "b" }),
      e("answer", IN, { decisionId: "c" }),
      e("park", IN),
      e("build-now", IN),
    ];
    expect(driveSummary(entries, trip, 4)).toBe("This drive: 3 answered (2 took the default), 1 parked, 1 build started; 4 still waiting.");
  });
  it("omits the default bracket and the waiting clause when they are zero; pluralises", () => {
    const entries = [e("answer", IN), e("later", IN), e("later", IN), e("build-now", IN), e("build-now", IN)];
    expect(driveSummary(entries, trip, 0)).toBe("This drive: 1 answered, 2 snoozed, 2 builds started.");
  });
  it("ignores entries outside the trip window", () => {
    const entries = [e("park", "2026-12-02T07:59:59.000Z"), e("park", "2026-12-02T08:40:01.000Z"), e("park", IN)];
    expect(driveSummary(entries, trip, 0)).toBe("This drive: 1 parked.");
    expect(driveSummary(entries.slice(0, 2), trip, 3)).toBe("Nothing was decided on this drive.");
  });
  it("an open trip has no end", () => {
    expect(driveSummary([e("park", "2030-01-01T00:00:00.000Z")], { startedAt: trip.startedAt }, 0)).toBe("This drive: 1 parked.");
  });
});
