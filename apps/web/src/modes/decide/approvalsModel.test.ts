import { describe, expect, it } from "vitest";
import { expiresIn, resultText } from "./approvalsModel.js";

describe("approvalsModel", () => {
  it("says already handled when FounderOS did nothing", () => {
    expect(resultText("already_handled", "approve")).toBe("Already handled");
    expect(resultText("gone", "reject")).toMatch(/^Gone/);
    expect(resultText("approved", "approve")).toBe("Approved");
    expect(resultText("rejected", "reject")).toBe("Rejected");
  });
  it("counts the time left", () => {
    const now = Date.parse("2026-12-28T12:00:00Z");
    expect(expiresIn("2026-12-28T12:30:00Z", now)).toBe("Expires in 30 min");
    expect(expiresIn("2026-12-28T15:00:00Z", now)).toBe("Expires in 3 h");
    expect(expiresIn("2026-12-28T11:00:00Z", now)).toBe("Expired");
  });
});
