import { toSpeech } from "@founderos/contract";
import { useCallback, useEffect, useRef, useState } from "react";
import type { OrbState } from "../components/orbState.js";
import { converse, type Deps } from "./converse.js";
import { canListen, listen, type Listening } from "./listen.js";
import { speak, stopSpeaking } from "./speak.js";

/**
 * The orb's voice loop: idle -> listening -> thinking -> (speaking) -> idle. One tap starts listening, the next stops it,
 * and a tap while speaking interrupts. After a reply that leaves a confirm card pending it listens once by itself. `onHeard` gets the final transcript and may return text to speak back.
 */
export function useVoice(
  onHeard: (transcript: string) => Promise<string | void> | string | void,
  hasPending: () => boolean = () => false,
) {
  const [state, setState] = useState<OrbState>("idle");
  const [heard, setHeard] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const session = useRef<Listening | undefined>(undefined);
  const run = useRef(0);
  const handler = useRef(onHeard);
  handler.current = onHeard;
  const pendingRef = useRef(hasPending);
  pendingRef.current = hasPending;
  const supported = canListen();

  const deps = useCallback(
    (mine: number): Deps => ({
      listen,
      speak: (text) => speak(toSpeech(text)),
      stopSpeaking,
      onHeard: (said) => handler.current(said),
      hasPending: () => pendingRef.current(),
      alive: () => run.current === mine,
      setState,
      setHeard,
      setProblem,
      setSession: (s) => (session.current = s),
    }),
    [],
  );

  const say = useCallback(
    async (text: string) => {
      await converse(deps(++run.current), text);
    },
    [deps],
  );

  const tap = useCallback(async () => {
    if (state === "thinking") return;
    if (state === "speaking") {
      run.current += 1;
      stopSpeaking();
      setState("idle");
      return;
    }
    if (state === "listening") {
      session.current?.stop();
      return;
    }
    if (!supported) return;
    await converse(deps(++run.current));
  }, [state, supported, deps]);

  /** End the current turn: stop listening and speaking, go idle. */
  const hush = useCallback(() => {
    run.current += 1;
    session.current?.cancel();
    session.current = undefined;
    stopSpeaking();
    setState("idle");
  }, []);

  useEffect(
    () => () => {
      run.current += 1;
      session.current?.cancel();
      stopSpeaking();
    },
    [],
  );

  return { state, tap, say, hush, heard, problem, supported };
}
