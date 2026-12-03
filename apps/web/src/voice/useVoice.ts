import { toSpeech } from "@founderos/contract";
import { useCallback, useEffect, useRef, useState } from "react";
import type { OrbState } from "../components/orbState.js";
import { canListen, listen, type Listening } from "./listen.js";
import { speak, stopSpeaking } from "./speak.js";

/**
 * The orb's voice loop: idle -> listening -> thinking -> (speaking) -> idle. One tap starts listening, the next stops it,
 * and a tap while speaking interrupts. `onHeard` gets the final transcript and may return text to speak back.
 */
export function useVoice(onHeard: (transcript: string) => Promise<string | void> | string | void) {
  const [state, setState] = useState<OrbState>("idle");
  const [heard, setHeard] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const session = useRef<Listening | undefined>(undefined);
  const run = useRef(0);
  const handler = useRef(onHeard);
  handler.current = onHeard;
  const supported = canListen();

  const say = useCallback(async (text: string) => {
    const mine = ++run.current;
    setState("speaking");
    await speak(toSpeech(text));
    if (run.current === mine) setState("idle");
  }, []);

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
    const s = listen();
    if (!s) return;
    const mine = ++run.current;
    session.current = s;
    setProblem(undefined);
    setState("listening");
    let said = "";
    try {
      said = await s.done;
    } catch (err) {
      if (run.current === mine) setProblem(err instanceof Error && err.message === "not-allowed" ? "The mic is blocked." : "The mic isn't working.");
    }
    if (run.current !== mine) return;
    session.current = undefined;
    if (!said) return setState("idle");
    setHeard(said);
    setState("thinking");
    const reply = await handler.current(said);
    if (run.current !== mine) return;
    if (reply) await say(reply);
    else setState("idle");
  }, [state, say]);

  useEffect(
    () => () => {
      run.current += 1;
      session.current?.cancel();
      stopSpeaking();
    },
    [],
  );

  return { state, tap, say, heard, problem, supported };
}
