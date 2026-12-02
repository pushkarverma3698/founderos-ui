import { describe, expect, it } from "vitest";
import type { Decision } from "@founderos/contract";
import { chosenText, driveCardText, driveGated, GATED_DRIVE_SAY, undoneText } from "./driveText.js";

const card = (over: Partial<Decision> = {}): Decision => ({
  id: "a", projectId: "founderos", taskId: "T-31", title: "t", question: "Ship it?", default: "Go ahead", reason: "other",
  reversible: true, askedAt: "2026-12-01T00:00:00Z", status: "waiting", ...over,
});

describe("driveText", () => {
  it("reads the question then the default", () => {
    expect(driveCardText(card())).toBe("Ship it? Default: Go ahead.");
    expect(driveCardText(card({ default: undefined }))).toBe("Ship it? There is no default.");
  });
  it("a gated row is read out and left for the screen", () => {
    const c = card({ reason: "money" });
    expect(driveGated(c)).toBe(true);
    expect(driveGated(card())).toBe(false);
    expect(driveCardText(c)).toBe(`Ship it? This spends money. ${GATED_DRIVE_SAY}`);
    expect(GATED_DRIVE_SAY).toBe("This one is for the screen.");
  });
  it("says back what it did", () => {
    expect(chosenText("default", card())).toBe("Took the default for founderos T-31");
    expect(chosenText("later", card())).toBe("Snoozed founderos T-31 for 4 hours");
    expect(chosenText("answer", card())).toBe("Sent your answer for founderos T-31");
    expect(undoneText(card())).toBe("Undone for founderos T-31");
  });
});
