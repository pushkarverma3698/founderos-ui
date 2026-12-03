import { afterEach, describe, expect, it, vi } from "vitest";
import { canListen, listen } from "./listen.js";
import { canSpeak, speak, stopSpeaking } from "./speak.js";
import { LISTEN_CAP_MS, speakCapMs, type NativeVoice } from "./bridge.js";

const g: Record<string, unknown> = Object.create(null);
Object.defineProperty(globalThis, "window", { get: () => g.window, set: (v) => (g.window = v), configurable: true });
afterEach(() => {
  delete g.window;
  vi.useRealTimers();
});

type W = { FounderOSVoice?: NativeVoice; __founderosVoiceEvent?: (json: string) => void; webkitSpeechRecognition?: unknown };
function install(over: Partial<NativeVoice> = {}) {
  const calls: string[] = [];
  const w: W = {};
  const bridge: NativeVoice = {
    startListening: (id, lang) => void calls.push(`listen:${id}:${lang}`),
    stopListening: () => void calls.push("stop"),
    cancelListening: () => void calls.push("cancel"),
    speak: (id, text) => void calls.push(`speak:${id}:${text}`),
    stopSpeaking: () => void calls.push("stopSpeaking"),
    ...over,
  };
  w.FounderOSVoice = bridge;
  g.window = w;
  const emit = (e: object) => w.__founderosVoiceEvent?.(JSON.stringify(e));
  const idOf = (prefix: string) => calls.find((c) => c.startsWith(prefix))!.split(":")[1]!;
  return { calls, emit, idOf, w };
}

describe("bridge selection", () => {
  it("prefers the bridge over the browser API", () => {
    const { w } = install();
    w.webkitSpeechRecognition = class {};
    expect(canListen()).toBe(true);
    expect(canSpeak()).toBe(true);
  });
  it("falls back to the browser when there is no bridge", () => {
    g.window = {};
    expect(canListen()).toBe(false);
    expect(listen()).toBeUndefined();
    expect(canSpeak()).toBe(false);
  });
  it("ignores a half-formed bridge", () => {
    g.window = { FounderOSVoice: {} };
    expect(canListen()).toBe(false);
  });
});

describe("bridge listen", () => {
  it("resolves with the final transcript", async () => {
    const { emit, idOf, calls } = install();
    const l = listen()!;
    expect(calls[0]).toMatch(/^listen:v\d+:en-IN$/);
    const id = idOf("listen");
    emit({ id, type: "result", text: "what is blocked" });
    emit({ id, type: "end" });
    await expect(l.done).resolves.toBe("what is blocked");
  });
  it("rejects with the error code when the mic is denied", async () => {
    const { emit, idOf } = install();
    const l = listen()!;
    const id = idOf("listen");
    emit({ id, type: "error", error: "not-allowed" });
    emit({ id, type: "end" });
    await expect(l.done).rejects.toThrow("not-allowed");
  });
  it("treats no-speech as an empty transcript", async () => {
    const { emit, idOf } = install();
    const l = listen()!;
    const id = idOf("listen");
    emit({ id, type: "error", error: "no-speech" });
    emit({ id, type: "end" });
    await expect(l.done).resolves.toBe("");
  });
  it("tries the next language when the first is unsupported", async () => {
    const { emit, calls } = install();
    const l = listen()!;
    const first = calls[0]!.split(":")[1]!;
    emit({ id: first, type: "error", error: "language-not-supported" });
    emit({ id: first, type: "end" });
    expect(calls[1]).toMatch(/:en-US$/);
    const second = calls[1]!.split(":")[1]!;
    emit({ id: second, type: "result", text: "hi" });
    emit({ id: second, type: "end" });
    await expect(l.done).resolves.toBe("hi");
  });
  it("ignores malformed events and events for other ids", async () => {
    const { w, emit, idOf } = install();
    const l = listen()!;
    const id = idOf("listen");
    w.__founderosVoiceEvent?.("{not json");
    emit({ id: "other", type: "result", text: "nope" });
    emit({ id, type: "result", text: "yes" });
    emit({ id, type: "end" });
    await expect(l.done).resolves.toBe("yes");
  });
  it("gives up at the time cap when native never ends", async () => {
    vi.useFakeTimers();
    const { calls } = install();
    const l = listen()!;
    const settled = l.done;
    await vi.advanceTimersByTimeAsync(LISTEN_CAP_MS + 1);
    await expect(settled).resolves.toBe("");
    expect(calls).toContain("cancel");
  });
  it("cancel drops the transcript", async () => {
    const { emit, idOf, calls } = install();
    const l = listen()!;
    const id = idOf("listen");
    l.cancel();
    expect(calls).toContain("cancel");
    emit({ id, type: "result", text: "late" });
    emit({ id, type: "end" });
    await expect(l.done).resolves.toBe("");
  });
});

describe("bridge speak", () => {
  it("resolves when native says it is spoken", async () => {
    const { emit, idOf } = install();
    let done = false;
    const p = speak("hello there").then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    emit({ id: idOf("speak"), type: "spoken" });
    await p;
    expect(done).toBe(true);
  });
  it("resolves at the time cap and never rejects", async () => {
    vi.useFakeTimers();
    install();
    const p = speak("hello");
    await vi.advanceTimersByTimeAsync(speakCapMs("hello") + 1);
    await expect(p).resolves.toBeUndefined();
  });
  it("resolves when the bridge throws", async () => {
    install({ speak: () => { throw new Error("boom"); } });
    await expect(speak("hi")).resolves.toBeUndefined();
  });
  it("skips blank text and routes stop to native", async () => {
    const { calls } = install();
    await speak("   ");
    expect(calls).toEqual([]);
    stopSpeaking();
    expect(calls).toEqual(["stopSpeaking"]);
  });
});
