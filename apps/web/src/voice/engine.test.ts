import { afterEach, describe, expect, it } from "vitest";
import { canListen, listen, type Recognition } from "./listen.js";
import { canSpeak, speak, stopSpeaking } from "./speak.js";

const g: Record<string, unknown> = Object.create(null);
Object.defineProperty(globalThis, "window", { get: () => g.window, set: (v) => (g.window = v), configurable: true });
Object.defineProperty(globalThis, "SpeechSynthesisUtterance", { get: () => g.SpeechSynthesisUtterance, set: (v) => (g.SpeechSynthesisUtterance = v), configurable: true });
afterEach(() => {
  delete g.window;
  delete g.SpeechSynthesisUtterance;
});

/** A recognition engine that behaves per language: "en-IN" is rejected when `rejectIndia`. */
function fakeEngine(opts: { say?: string; error?: string; rejectIndia?: boolean }) {
  const langs: string[] = [];
  class Fake implements Recognition {
    lang = "";
    continuous = false;
    interimResults = false;
    onresult: Recognition["onresult"] = null;
    onerror: Recognition["onerror"] = null;
    onend: Recognition["onend"] = null;
    start() {
      langs.push(this.lang);
      queueMicrotask(() => {
        if (opts.rejectIndia && this.lang === "en-IN") this.onerror?.({ error: "language-not-supported" });
        else if (opts.error) this.onerror?.({ error: opts.error });
        else if (opts.say !== undefined) this.onresult?.({ results: { length: 2, 0: { isFinal: false, 0: { transcript: "ignored" } }, 1: { isFinal: true, 0: { transcript: ` ${opts.say} ` } } } });
        this.onend?.();
      });
    }
    stop() {}
    abort() {}
  }
  return { Fake, langs };
}

describe("listen", () => {
  it("is absent without the API", () => {
    g.window = {};
    expect(canListen()).toBe(false);
    expect(listen()).toBeUndefined();
  });

  it("returns the final transcript, en-IN first", async () => {
    const { Fake, langs } = fakeEngine({ say: "take the default" });
    g.window = { webkitSpeechRecognition: Fake };
    expect(canListen()).toBe(true);
    await expect(listen()?.done).resolves.toBe("take the default");
    expect(langs).toEqual(["en-IN"]);
  });

  it("falls back to en-US when en-IN is not supported", async () => {
    const { Fake, langs } = fakeEngine({ say: "later", rejectIndia: true });
    g.window = { SpeechRecognition: Fake };
    await expect(listen()?.done).resolves.toBe("later");
    expect(langs).toEqual(["en-IN", "en-US"]);
  });

  it("resolves empty on no-speech and rejects when the mic is blocked", async () => {
    g.window = { SpeechRecognition: fakeEngine({ error: "no-speech" }).Fake };
    await expect(listen()?.done).resolves.toBe("");
    g.window = { SpeechRecognition: fakeEngine({ error: "not-allowed" }).Fake };
    await expect(listen()?.done).rejects.toThrow("not-allowed");
  });
});

describe("speak", () => {
  it("does nothing without speechSynthesis", async () => {
    g.window = {};
    expect(canSpeak()).toBe(false);
    await speak("hello");
    stopSpeaking();
  });

  it("queues utterances in order and stop cancels", async () => {
    const queue: { text: string; onend?: () => void }[] = [];
    let cancelled = 0;
    g.SpeechSynthesisUtterance = class {
      lang = "";
      onend?: () => void;
      onerror?: () => void;
      constructor(public text: string) {}
    };
    g.window = { speechSynthesis: { speak: (u: { text: string; onend?: () => void }) => queue.push(u), cancel: () => { cancelled++; queue.splice(0).forEach((u) => u.onend?.()); } } };
    expect(canSpeak()).toBe(true);
    const order: string[] = [];
    const a = speak("one").then(() => order.push("one"));
    const b = speak("two").then(() => order.push("two"));
    expect(queue.map((u) => u.text)).toEqual(["one", "two"]);
    stopSpeaking();
    await Promise.all([a, b]);
    expect(cancelled).toBe(1);
    expect(order).toEqual(["one", "two"]);
    await speak("   ");
  });
});
