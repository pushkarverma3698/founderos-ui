import { describe, expect, it } from "vitest";
import type { Decision } from "@founderos/contract";
import { detailLines, isGated, linkHref, queueOf, swipeChoice, waitedText } from "./describe.js";

const base: Decision = {
  id: "d1", projectId: "lantern", taskId: "T-1", title: "Title", question: "Q?", default: "Yes",
  reason: "other", reversible: true, askedAt: "2026-01-01T00:00:00.000Z", status: "waiting",
};
const at = (min: number) => Date.parse(base.askedAt) + min * 60_000;

describe("decide helpers", () => {
  it("queues waiting rows oldest first", () => {
    const rows = [
      { ...base, id: "new", askedAt: "2026-01-02T00:00:00.000Z" },
      { ...base, id: "old" },
      { ...base, id: "held", status: "pending" as const },
      { ...base, id: "snz", status: "snoozed" as const },
    ];
    expect(queueOf(rows).map((d) => d.id)).toEqual(["old", "new"]);
  });
  it("words the wait", () => {
    expect(waitedText(base.askedAt, at(0))).toBe("just now");
    expect(waitedText(base.askedAt, at(20))).toBe("20 min");
    expect(waitedText(base.askedAt, at(300))).toBe("5 h");
    expect(waitedText(base.askedAt, at(60 * 24 * 3))).toBe("3 days");
  });
  it("shows the reason in plain words and flags what cannot be undone", () => {
    const text = detailLines({ ...base, reason: "money", reversible: false }, at(5)).join(" ");
    expect(text).toContain("This spends money.");
    expect(text).toContain("can't be undone");
    expect(text).toContain("Default: Yes");
  });
  it("swipes right to default and left to later, never on a gated row", () => {
    expect(swipeChoice(base, 120, 5)).toBe("default");
    expect(swipeChoice(base, -120, 5)).toBe("later");
    expect(swipeChoice(base, 40, 0)).toBeUndefined();
    expect(swipeChoice(base, 100, 100)).toBeUndefined();
    for (const reason of ["money", "secret", "send", "personal", "data", "access"] as const) {
      expect(isGated({ reason })).toBe(true);
      expect(swipeChoice({ reason }, 200, 0)).toBeUndefined();
    }
  });
});

describe("linkHref", () => {
  it("links http and https only", () => {
    expect(linkHref({ url: "https://example.invalid/p/pull/1" })).toBe("https://example.invalid/p/pull/1");
    expect(linkHref({ url: "http://example.invalid/x" })).toBe("http://example.invalid/x");
    for (const url of ["javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd", "ftp://example.invalid/x", "not a url", undefined]) {
      expect(linkHref({ url })).toBeUndefined();
    }
  });
});
