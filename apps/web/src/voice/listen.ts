/** Speech in through the Android app's native bridge when present, else the browser's own SpeechRecognition (en-IN, then en-US). No cloud speech-to-text, no key. */
type Result = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { results: { length: number; [i: number]: Result } };
export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
import { BridgeRecognition, nativeVoice } from "./bridge.js";
type Ctor = new () => Recognition;
type Host = { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };

export const LANGS = ["en-IN", "en-US"];
/** Errors that mean "no usable transcript" rather than "the mic is unavailable". */
const QUIET = new Set(["no-speech", "aborted"]);

function ctor(): Ctor | undefined {
  if (typeof window === "undefined") return undefined;
  if (nativeVoice()) return BridgeRecognition; // the Android app's native speech wins where the WebView has none
  const w = window as Window & Host;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function canListen(): boolean {
  return ctor() !== undefined;
}

export type Listening = {
  /** The final transcript: "" when nothing was heard. Rejects with the engine's error code when the mic is unavailable. */
  done: Promise<string>;
  /** Stop listening and deliver what was heard so far. */
  stop(): void;
  /** Stop listening and drop it. */
  cancel(): void;
};

/** Start listening. Returns undefined where the API is missing. A language the engine rejects falls through to the next one. */
export function listen(langs: string[] = LANGS): Listening | undefined {
  const Engine = ctor();
  if (!Engine) return undefined;
  let current: Recognition | undefined;
  let dropped = false;
  const done = new Promise<string>((resolve, reject) => {
    const attempt = (i: number): void => {
      const rec = new Engine();
      current = rec;
      rec.lang = langs[i] ?? "en-US";
      rec.continuous = false;
      rec.interimResults = false;
      let transcript = "";
      let failure: string | undefined;
      rec.onresult = (e) => {
        for (let r = 0; r < e.results.length; r++) {
          const res = e.results[r];
          if (res?.isFinal) transcript += `${transcript ? " " : ""}${res[0].transcript.trim()}`;
        }
      };
      rec.onerror = (e) => {
        failure = e.error;
      };
      rec.onend = () => {
        if (dropped) return resolve("");
        if (failure === "language-not-supported" && i + 1 < langs.length) return attempt(i + 1);
        if (failure && !QUIET.has(failure)) return reject(new Error(failure));
        resolve(transcript.trim());
      };
      try {
        rec.start();
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    };
    attempt(0);
  });
  return {
    done,
    stop: () => current?.stop(),
    cancel: () => {
      dropped = true;
      current?.abort();
    },
  };
}
