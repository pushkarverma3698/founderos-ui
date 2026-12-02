import { describe, expect, it } from "vitest";
import type { Decision } from "@founderos/contract";
import { decideVoice, GATED_SAY, spokenCard } from "./voiceIntent.js";

const card = (over: Partial<Decision> = {}): Decision =>
  ({ id: "d1", projectId: "alpha", taskId: "T-1", title: "t", question: "Ship it?", default: "Yes", reason: "other", reversible: true, status: "waiting", askedAt: "2026-12-02T00:00:00.000Z", ...over }) as Decision;
const now = Date.parse("2026-12-02T00:10:00.000Z");

describe("decideVoice", () => {
  it("takes the default, snoozes and answers an ordinary row", () => {
    expect(decideVoice(card(), { kind: "default" }, false, now)).toEqual({ kind: "choose", choice: "default" });
    expect(decideVoice(card(), { kind: "later" }, false, now)).toEqual({ kind: "choose", choice: "later" });
    expect(decideVoice(card(), { kind: "answer", text: "cheaper" }, false, now)).toEqual({ kind: "choose", choice: "answer", text: "cheaper" });
  });
  it.each(["money", "secret", "send", "personal", "data", "access"] as const)("a %s row is buttons only", (reason) => {
    for (const kind of ["default", "later"] as const) expect(decideVoice(card({ reason }), { kind }, false, now)).toEqual({ kind: "say", text: GATED_SAY });
    expect(decideVoice(card({ reason }), { kind: "answer", text: "x" }, false, now).kind).toBe("say");
  });
  it("refuses a missing default", () => {
    expect(decideVoice(card({ default: undefined }), { kind: "default" }, false, now).kind).toBe("say");
  });
  it("undo works only with something to undo, even with no card", () => {
    expect(decideVoice(undefined, { kind: "undo" }, true, now)).toEqual({ kind: "undo" });
    expect(decideVoice(card(), { kind: "undo" }, false, now).kind).toBe("say");
  });
  it("read it again speaks the question and the default", () => {
    const a = decideVoice(card(), { kind: "repeat" }, false, now);
    expect(a).toEqual({ kind: "say", text: spokenCard(card(), now) });
    expect(spokenCard(card(), now)).toContain("Ship it?");
    expect(spokenCard(card(), now)).toContain("Default: Yes.");
  });
  it("unknown input gets the hint", () => {
    expect(decideVoice(card(), { kind: "none" }, false, now).kind).toBe("say");
  });
});
