/**
 * The Android app's native speech (SpeechRecognizer + TextToSpeech), exposed to the page as `window.FounderOSVoice`.
 * Android WebView has no SpeechRecognition, so the page talks to this instead. Native answers through
 * `window.__founderosVoiceEvent(json)`; every event carries the id of the call it belongs to.
 */
import type { Recognition } from "./listen.js";

export type NativeVoice = {
  startListening(id: string, lang: string): void;
  stopListening(): void;
  cancelListening(): void;
  speak(id: string, text: string, lang: string): void;
  stopSpeaking(): void;
};
type VoiceEvent = { id: string; type: "result" | "error" | "end" | "spoken"; text?: string; error?: string };
type Listener = (e: VoiceEvent) => void;
type Host = { FounderOSVoice?: NativeVoice; __founderosVoiceEvent?: (json: string) => void };

/** A listen that gets no end from native is cut off here, so a stuck recognizer cannot hang the orb. */
export const LISTEN_CAP_MS = 30_000;
/** Longest wait for a spoken reply: a base plus time per character, capped. */
export function speakCapMs(text: string): number {
  return Math.min(120_000, 5_000 + text.length * 120);
}

const listeners = new Map<string, Listener>();
let seq = 0;

export function nativeVoice(): NativeVoice | undefined {
  if (typeof window === "undefined") return undefined;
  const v = (window as Window & Host).FounderOSVoice;
  return v && typeof v.startListening === "function" && typeof v.speak === "function" ? v : undefined;
}

function nextId(): string {
  return `v${++seq}`;
}

function subscribe(id: string, fn: Listener): () => void {
  const w = window as Window & Host;
  w.__founderosVoiceEvent = (json: string) => {
    let e: VoiceEvent;
    try {
      e = JSON.parse(json) as VoiceEvent;
    } catch {
      return; // allow-failopen: a malformed event from native is ignored; the call's time cap ends the wait
    }
    listeners.get(e.id)?.(e);
  };
  listeners.set(id, fn);
  return () => listeners.delete(id);
}

/** The browser's Recognition shape on top of the native bridge, so listen.ts runs one code path for both. */
export class BridgeRecognition implements Recognition {
  lang = "en-US";
  continuous = false;
  interimResults = false;
  onresult: Recognition["onresult"] = null;
  onerror: Recognition["onerror"] = null;
  onend: Recognition["onend"] = null;
  private id = nextId();
  private off: (() => void) | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private ended = false;

  start(): void {
    const native = nativeVoice();
    if (!native) throw new Error("no-bridge");
    this.off = subscribe(this.id, (e) => {
      if (e.type === "result" && e.text) this.onresult?.({ results: { length: 1, 0: { isFinal: true, 0: { transcript: e.text } } } });
      else if (e.type === "error") this.onerror?.({ error: e.error ?? "error" });
      else if (e.type === "end") this.finish();
    });
    this.timer = setTimeout(() => {
      nativeVoice()?.cancelListening();
      this.onerror?.({ error: "no-speech" });
      this.finish();
    }, LISTEN_CAP_MS);
    native.startListening(this.id, this.lang);
  }

  stop(): void {
    nativeVoice()?.stopListening();
  }

  abort(): void {
    nativeVoice()?.cancelListening();
  }

  private finish(): void {
    if (this.ended) return;
    this.ended = true;
    if (this.timer) clearTimeout(this.timer);
    this.off?.();
    this.onend?.();
  }
}

/** Speak through native TTS. Resolves on "spoken", or at the time cap. Never rejects. */
export function nativeSpeak(native: NativeVoice, text: string): Promise<void> {
  return new Promise<void>((resolve) => {
    const id = nextId();
    const done = () => {
      clearTimeout(timer);
      off();
      resolve();
    };
    const timer = setTimeout(done, speakCapMs(text));
    const off = subscribe(id, (e) => {
      if (e.type === "spoken" || e.type === "error") done();
    });
    try {
      native.speak(id, text, "en-IN");
    } catch {
      done(); // allow-failopen: speech is best effort; the reply is still on screen
    }
  });
}
