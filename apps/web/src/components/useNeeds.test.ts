import { describe, expect, it } from "vitest";
import type { Need, NeedList } from "@founderos/contract";
import { chipCount } from "./useNeeds.js";

const need = (id: string, over: Partial<Need> = {}): Need => ({
  id, source: "tracker", project: "p", what: "w", why: "y", default: "d", action: { label: "a", decisionId: id }, askedAt: "2026-12-02T00:00:00Z", ...over,
});
const pr = need("pr-p-1", { source: "pr", action: { label: "Open PR", url: "https://example.invalid/pull/1" } });
const placeholder = need("approvals", { source: "approvals", placeholder: true, action: { label: "Approve in Telegram" } });
const list: NeedList = { needs: [need("a"), need("b"), pr, placeholder], count: 3, auto: [] };

describe("chipCount", () => {
  it("uses the list's own count outside Decide", () => {
    expect(chipCount(list, null)).toBe(3);
    expect(chipCount(null, null)).toBeNull();
  });
  it("in Decide, the live queue plus the needs that are not cards, never the placeholder", () => {
    expect(chipCount(list, 1)).toBe(2);
    expect(chipCount(list, 0)).toBe(1);
    expect(chipCount(null, 2)).toBeNull();
  });
});
