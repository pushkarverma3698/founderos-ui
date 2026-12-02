import { describe, expect, it } from "vitest";
import { checkCard, listCommands, releaseText, parseCommandText, COMMANDS, type TapCard } from "./index.js";

const card: TapCard = {
  commandId: "merge-pr",
  tier: 3,
  summary: "Merge",
  args: {},
  pins: { expiresAt: "2026-12-02T10:05:00.000Z", headSha: "abc123", amountCap: 100 },
};
const at = (iso: string) => new Date(iso);

describe("checkCard", () => {
  it("is valid before expiry on the same head and under the cap", () => {
    expect(checkCard(card, { at: at("2026-12-02T10:00:00Z"), headSha: "abc123", amount: 100 })).toEqual({ valid: true });
  });
  it("is void once the PR head moves", () => {
    expect(checkCard(card, { at: at("2026-12-02T10:00:00Z"), headSha: "def456" })).toEqual({ valid: false, reason: "head-moved" });
  });
  it("is void once it has expired", () => {
    expect(checkCard(card, { at: at("2026-12-02T10:05:00Z"), headSha: "abc123" })).toEqual({ valid: false, reason: "expired" });
  });
  it("is void over the amount cap", () => {
    expect(checkCard(card, { at: at("2026-12-02T10:00:00Z"), headSha: "abc123", amount: 101 })).toEqual({ valid: false, reason: "amount-over-cap" });
  });
});

describe("parseCommandText", () => {
  it.each([
    ["what is waiting", "waiting"], ["Status?", "status"], ["brief me", "brief"], ["take the default", "take-default"], ["skip", "later"],
    ["Is it promoted?", "release"], ["is it in prod", "release"], ["what is in prod", "release"], ["whats in prod", "release"],
  ])("%s -> %s", (said, id) => expect(parseCommandText(said).id).toBe(id));
  it("keeps the answer text", () => expect(parseCommandText("answer use postgres")).toEqual({ id: "answer", args: { text: "use postgres" } }));
  it("never returns a tier 2-3 command", () => {
    for (const said of ["merge pr 4", "spend 100", "approve send", "yes do it", "later", "answer merge it", "what is waiting"]) {
      const id = parseCommandText(said).id;
      if (id) expect(COMMANDS[id].tier).toBeLessThan(2);
    }
  });
  it("returns none for noise", () => expect(parseCommandText("blah blah").id).toBeUndefined());
});

describe("release command", () => {
  it("is a tier 0 read on every channel, voice and car included", () => {
    expect(COMMANDS.release.tier).toBe(0);
    expect(COMMANDS.release.channels).toContain("car");
  });
});

describe("releaseText", () => {
  const prod = { sha: "100efb92aaaa", at: "2026-12-01T20:52:00Z" };
  it("says the whole line", () => {
    const r = { aheadBy: 4, promotionPr: { number: 1426, url: "https://example.invalid/pull/1426", ci: "green" as const }, nextAutomergeAt: "2026-12-02T15:47:00Z", prod };
    expect(releaseText(r)).toBe("beta 4 ahead · promotion #1426 CI green · merges itself at 15:47 · prod 100efb92 since 1 Dec 20:52");
  });
  it("says no promotion PR", () => expect(releaseText({ aheadBy: 4, prod })).toBe("beta 4 ahead, no promotion PR · prod 100efb92 since 1 Dec 20:52"));
  it("says no deploy", () => expect(releaseText({ aheadBy: 2 })).toBe("beta 2 ahead, no promotion PR · no deploy seen"));
  it("says level", () => expect(releaseText({ aheadBy: 0, prod })).toBe("beta level with main · prod 100efb92 since 1 Dec 20:52"));
});

describe("listCommands", () => {
  it("lists every registry command with tier, channels and typed args", () => {
    const { commands } = listCommands();
    expect(commands.map((c) => c.id).sort()).toEqual(Object.keys(COMMANDS).sort());
    const merge = commands.find((c) => c.id === "merge-pr")!;
    expect(merge.tier).toBe(3);
    expect(merge.args).toEqual([
      { name: "projectId", required: true, kind: "string" },
      { name: "pr", required: true, kind: "number" },
    ]);
    expect(commands.find((c) => c.id === "brief")!.args[0]).toEqual({ name: "since", required: false, kind: "string" });
  });
});
