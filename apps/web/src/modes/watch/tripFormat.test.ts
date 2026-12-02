import { describe, expect, it } from "vitest";
import { duration } from "./tripFormat.js";

const t = (endedAt?: string) => ({ id: "a", startedAt: "2026-12-02T08:00:00.000Z", endedAt });

describe("duration", () => {
  it("reads minutes, hours, and an open trip", () => {
    expect(duration(t("2026-12-02T08:40:00.000Z"))).toBe("40 min");
    expect(duration(t("2026-12-02T09:05:00.000Z"))).toBe("1 h 05 min");
    expect(duration(t())).toBe("driving");
  });
});
