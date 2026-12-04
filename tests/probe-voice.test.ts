import { describe, expect, it } from "vitest";
import { ACK, buildResult, formatReport, isDone, parseArgs, DEFAULT_URL, DEFAULT_SAY_CMD } from "../scripts/probe-voice-lib.mjs";
import { ACK as WEB_ACK } from "../apps/web/src/voice/converse.js";

describe("probe-voice parseArgs", () => {
  it("defaults the url and say command", () => {
    const o = parseArgs(["what needs me today"]);
    expect(o).toMatchObject({ phrase: "what needs me today", url: DEFAULT_URL, sayCmd: DEFAULT_SAY_CMD });
    expect(DEFAULT_URL).toBe("http://127.0.0.1:18790");
  });
  it("takes overrides in both forms and joins loose words", () => {
    const o = parseArgs(["--url", "http://x:1", "--say-cmd=espeak", "what", "is", "up", "--timeout", "10", "--headless"]);
    expect(o).toMatchObject({ phrase: "what is up", url: "http://x:1", sayCmd: "espeak", timeoutS: 10, headless: true });
  });
  it("rejects a missing phrase, unknown flag, bad timeout", () => {
    expect(() => parseArgs([])).toThrow(/phrase/);
    expect(() => parseArgs(["hi", "--nope"])).toThrow(/unknown/);
    expect(() => parseArgs(["hi", "--timeout", "0"])).toThrow(/timeout/);
    expect(() => parseArgs(["hi", "--url"])).toThrow(/value/);
  });
  it("allows --help without a phrase", () => {
    expect(parseArgs(["--help"]).help).toBe(true);
  });
});

describe("probe-voice buildResult", () => {
  it("exits 0 when heard and spoken, with seconds", () => {
    const r = buildResult({ heard: " what needs me today ", reply: "Two things.", spoken: ["Two things."], startedMs: 1000, endedMs: 5240 });
    expect(r.exitCode).toBe(0);
    expect(r.result).toEqual({ heard: "what needs me today", reply: "Two things.", spoken: ["Two things."], seconds: 4.2 });
  });
  it("exits non-zero when nothing was heard", () => {
    const r = buildResult({ heard: "", reply: "", spoken: ["I didn't catch that"], startedMs: 0, endedMs: 1000 });
    expect(r.exitCode).toBe(1);
    expect(r.problems).toEqual(["nothing was heard"]);
  });
  it("exits non-zero when nothing was spoken", () => {
    const r = buildResult({ heard: "hi", reply: "x", spoken: ["  "], startedMs: 0, endedMs: 1000 });
    expect(r.exitCode).toBe(1);
    expect(r.problems).toEqual(["nothing was spoken"]);
  });
  it("reports both problems and prints FAIL", () => {
    const r = buildResult({ startedMs: 0, endedMs: 0 });
    expect(r.problems).toHaveLength(2);
    expect(formatReport(r)).toContain("FAIL: nothing was heard; nothing was spoken");
  });
  it("prints the four fields", () => {
    const out = formatReport(buildResult({ heard: "a", reply: "b", spoken: ["c"], startedMs: 0, endedMs: 2000 }));
    expect(out).toMatch(/heard:\s+a\nreply:\s+b\nspoken:\s+"c"\nseconds: 2\nOK/);
  });
});

describe("probe-voice holding line (T-68)", () => {
  it("uses the same holding line as the orb", () => {
    expect(ACK).toBe(WEB_ACK);
  });
  it("is not done, and fails, when only the holding line was spoken", () => {
    const seen = { heard: "what needs me today", reply: "", spoken: [ACK] };
    expect(isDone(seen)).toBe(false);
    const r = buildResult({ ...seen, startedMs: 0, endedMs: 2000 });
    expect(r.exitCode).toBe(1);
    expect(r.problems).toEqual(["only the holding line was spoken, no answer", "no reply on screen"]);
  });
  it("is done, and passes, once the real reply is on screen and spoken after the holding line", () => {
    const seen = { heard: "what needs me today", reply: "Two things.", spoken: [ACK, "Two things."] };
    expect(isDone(seen)).toBe(true);
    expect(buildResult({ ...seen, startedMs: 0, endedMs: 9000 }).exitCode).toBe(0);
  });
});
