import { describe, expect, it } from "vitest";
import { chipText, headline, orbAriaLabel, orbLabel, type OrbState } from "./orbState.js";

describe("orb labels", () => {
  const cases: [OrbState, string, string][] = [
    ["idle", "Tap the orb to ask", "Talk to FounderOS"],
    ["listening", "Listening", "Stop"],
    ["thinking", "Thinking", "Stop"],
    ["speaking", "Speaking · tap to stop", "Stop"],
  ];
  it.each(cases)("%s", (state, label, aria) => {
    expect(orbLabel(state)).toBe(label);
    expect(orbAriaLabel(state)).toBe(aria);
  });
});

describe("chip and headline", () => {
  it("says All clear at zero", () => {
    expect(chipText(0)).toBe("All clear");
    expect(headline(0)).toBe("All clear.");
  });
  it("counts who needs him", () => {
    expect(chipText(3)).toBe("3 need you");
    expect(headline(3)).toBe("3 need you.");
  });
});
