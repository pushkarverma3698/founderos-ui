import type { OrbState } from "../components/orbState.js";
import type { Listening } from "./listen.js";

export const LISTEN_CAP_MS = 20_000;
export const SPEAK_BASE_CAP_MS = 6_000;
export const SPEAK_PER_CHAR_CAP_MS = 90;
export const MISSED = "I didn't catch that";
/** A spoken question whose reply is slower than this gets a short acknowledgement, so first audio lands inside 3 s (T-61). */
export const ACK_AFTER_MS = 1_500;
export const ACK = "One moment, checking.";

export type Deps = {
  listen: () => Listening | undefined;
  speak: (text: string) => Promise<void>;
  stopSpeaking: () => void;
  onHeard: (transcript: string) => Promise<string | void> | string | void;
  /** True while a confirm card the orb just read back waits for his answer. */
  hasPending: () => boolean;
  /** False once a newer tap, an interrupt or unmount took over this turn. */
  alive: () => boolean;
  setState: (s: OrbState) => void;
  setHeard: (said: string) => void;
  setProblem: (p: string | undefined) => void;
  setSession: (s: Listening | undefined) => void;
};

/** Await `p`, but give up after `ms`: mobile Chrome sometimes never fires onend, and the orb must not hang. */
function capped<T>(p: Promise<T>, ms: number, onTimeout: () => void, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => {
      onTimeout();
      resolve(fallback);
    }, ms);
    p.then(
      (v) => (clearTimeout(timer), resolve(v)),
      () => (clearTimeout(timer), resolve(fallback)),
    );
  });
}

export function speakCapped(d: Pick<Deps, "speak" | "stopSpeaking">, text: string): Promise<void> {
  return capped(d.speak(text), SPEAK_BASE_CAP_MS + SPEAK_PER_CHAR_CAP_MS * text.length, d.stopSpeaking, undefined);
}

/**
 * Hand `said` to onHeard. If the reply is not back after ACK_AFTER_MS, say ACK once; the real reply is spoken after it ends.
 * The ack is not a turn: it never counts toward auto-listen and is skipped when the reply wins the race.
 */
async function answer(d: Deps, said: string): Promise<{ reply: string | void; ack?: Promise<void> }> {
  let done = false;
  const work = Promise.resolve(d.onHeard(said)).finally(() => (done = true));
  let ack: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      if (d.alive()) {
        d.setState("speaking");
        // Back to thinking once the ack ends, while the reply is still on its way.
        ack = speakCapped(d, ACK).then(() => (d.alive() && !done ? d.setState("thinking") : undefined));
      }
      resolve();
    }, ACK_AFTER_MS);
  });
  const reply = await Promise.race([work, slow.then(() => work)]).finally(() => clearTimeout(timer));
  return { reply, ack };
}

/**
 * One spoken exchange. Listens (or first speaks `opening`), sends what he said to `onHeard`, speaks the reply. After a reply that
 * leaves a confirm card pending it listens once more by itself, so a yes or no needs no tap. Nothing heard: says "I didn't catch
 * that" and listens once more, then goes idle. It only ever passes the transcript on; it never runs an action itself.
 */
export async function converse(d: Deps, opening?: string): Promise<void> {
  let autoLeft = 1;
  let retryLeft = 1;
  let first = true;
  const idle = () => d.setState("idle");

  if (opening !== undefined) {
    d.setState("speaking");
    await speakCapped(d, opening);
    if (!d.alive()) return;
    if (!d.hasPending()) return idle();
    autoLeft = 0;
    first = false;
  }

  for (;;) {
    const s = d.listen();
    if (!s) return idle();
    d.setSession(s);
    d.setState("listening");
    if (first) d.setProblem(undefined);
    first = false;
    let failed = false;
    const done = s.done.catch((err: unknown) => {
      failed = true;
      d.setProblem(err instanceof Error && err.message === "not-allowed" ? "The mic is blocked." : "The mic isn't working.");
      return "";
    });
    const said = await capped(done, LISTEN_CAP_MS, () => s.cancel(), "");
    if (!d.alive()) return;
    d.setSession(undefined);
    // A mic that failed is not silence: show the problem, don't say "I didn't catch that" or try again.
    if (failed) return idle();

    if (!said) {
      if (retryLeft-- <= 0) return idle();
      d.setState("speaking");
      await speakCapped(d, MISSED);
      if (!d.alive()) return;
      continue;
    }

    d.setHeard(said);
    d.setState("thinking");
    const { reply, ack } = await answer(d, said);
    if (!d.alive()) return;
    if (ack) await ack;
    if (!d.alive()) return;
    if (!reply) return idle();
    d.setState("speaking");
    await speakCapped(d, reply);
    if (!d.alive()) return;
    if (autoLeft > 0 && d.hasPending()) {
      autoLeft--;
      retryLeft = 1;
      continue;
    }
    return idle();
  }
}
