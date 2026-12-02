import { describe, expect, it } from "vitest";
import type { Brief } from "@founderos/contract";
import { briefOrbLabel, emptyText, proofBadge, spokenBrief } from "./briefText.js";

const T = "2026-12-01T10:00:00.000Z";
const brief = (projects: Brief["projects"]): Brief => ({ since: T, generatedAt: T, projects });

describe("brief text", () => {
  it("empty state names the time", () => {
    const now = new Date(T);
    expect(emptyText(T, now)).toMatch(/^Nothing moved since \d{1,2}:\d{2} [ap]m$/);
    expect(emptyText(T, new Date("2026-12-05T10:00:00.000Z"))).toMatch(/^Nothing moved since \d{1,2}:\d{2} [ap]m on 1 Dec$/);
  });
  it("spoken text joins headlines and details, and says the empty state for none", () => {
    const p = { projectId: "a", name: "A", ciState: "green" as const, lines: [] };
    expect(spokenBrief(brief([{ ...p, headline: "A: 1 merged", detail: "Fix it" }, { ...p, headline: "B: CI red", detail: "" }]))).toBe("A: 1 merged. Fix it. B: CI red.");
    expect(spokenBrief(brief([]))).toMatch(/^Nothing moved since/);
  });
  it("orb label", () => {
    expect(briefOrbLabel("idle", true)).toBe("Tap the orb to read aloud");
    expect(briefOrbLabel("speaking", true)).toBe("Speaking · tap to stop");
    expect(briefOrbLabel("idle", false)).toBe("Read aloud isn't available here");
  });
});

describe("proofBadge", () => {
  const base = { verified: ["ran it"], notVerified: [], checksUrl: "u/checks" };
  it("names the three states", () => {
    expect(proofBadge({ ...base, status: "verified" })).toBe("Verified");
    expect(proofBadge({ ...base, status: "none", verified: [] })).toBe("No proof");
    expect(proofBadge({ ...base, status: "not-verified", notVerified: ["the car", "slow network"] })).toBe("2 not verified: the car");
  });
});
