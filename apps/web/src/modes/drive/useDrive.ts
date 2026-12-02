import { useCallback, useEffect, useRef, useState } from "react";
import { BriefSchema, type Decision } from "@founderos/contract";
import { parseIntent } from "../../voice/intents.js";
import { listen } from "../../voice/listen.js";
import { url } from "../../base.js";
import { speak, stopSpeaking } from "../../voice/speak.js";
import { spokenBrief } from "../brief/briefText.js";
import { decideVoice } from "../decide/voiceIntent.js";
import { useDecisions, type Choice } from "../decide/useDecisions.js";
import { chosenText, driveCardText, driveGated, UNDO_MS, undoneText } from "./driveText.js";

export type DrivePhase = "idle" | "speaking" | "listening";
type Last = { card: Decision; at: number };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Drive mode's loop on the T-11 voice core: read the brief, then each decision, listen for one command, say back what was done.
 * Gated rows are read out and skipped. "undo" works for 10 s and brings the row back to be read again.
 */
export function useDrive() {
  const decisions = useDecisions(true);
  const latest = useRef(decisions);
  latest.current = decisions;
  const [phase, setPhase] = useState<DrivePhase>("idle");
  const [line, setLine] = useState("");
  const [heard, setHeard] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const run = useRef(0);
  const session = useRef<ReturnType<typeof listen>>(undefined);

  const stop = useCallback(() => {
    run.current += 1;
    session.current?.cancel();
    session.current = undefined;
    stopSpeaking();
    setPhase("idle");
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(async () => {
    const mine = ++run.current;
    const alive = () => run.current === mine;
    setProblem(undefined);
    setHeard(undefined);
    const say = async (text: string) => {
      if (!alive()) return;
      setLine(text);
      setPhase("speaking");
      await speak(text);
    };
    const hear = async (): Promise<string | undefined> => {
      const s = listen();
      if (!s) {
        setProblem("This browser cannot listen. Use the screen.");
        return undefined;
      }
      session.current = s;
      setPhase("listening");
      try {
        return await s.done;
      } catch (err) {
        setProblem(err instanceof Error && err.message === "not-allowed" ? "The mic is blocked." : "The mic isn't working.");
        return undefined;
      } finally {
        session.current = undefined;
      }
    };

    try {
      try {
        const res = await fetch(url("/api/brief"));
        await say(spokenBrief(BriefSchema.parse(await res.json())));
      } catch {
        // allow-failopen: a missing brief must not stop the decisions; the line says so
        await say("The brief is not available.");
      }
      for (let i = 0; i < 50 && latest.current.queue === null && alive(); i++) await sleep(100);

      const done = new Set<string>();
      let retry: Decision | undefined;
      let last: Last | undefined;
      let empties = 0;
      const front = () => latest.current.queue?.find((c) => !done.has(c.id));
      const canUndo = () => last !== undefined && Date.now() - last.at < UNDO_MS;

      while (alive()) {
        const card = retry ?? front();
        retry = undefined;
        if (!card) {
          await say("All clear. Eyes on the road.");
          if (!canUndo() || !alive()) break;
          const said = await hear();
          if (!said || !alive() || parseIntent(said).kind !== "undo") break;
          setHeard(said);
          await latest.current.undoLast();
          done.delete(last!.card.id);
          retry = last!.card;
          await say(undoneText(retry));
          last = undefined;
          continue;
        }
        await say(driveCardText(card));
        if (driveGated(card)) {
          done.add(card.id);
          continue;
        }
        const said = await hear();
        if (!alive() || said === undefined) break;
        if (!said) {
          if (++empties >= 3) {
            await say("I heard nothing. Drive is paused.");
            break;
          }
          retry = card;
          continue;
        }
        empties = 0;
        setHeard(said);
        const action = decideVoice(card, parseIntent(said), canUndo(), Date.now());
        if (action.kind === "say") {
          await say(action.text);
          retry = card;
        } else if (action.kind === "undo") {
          const back = last!.card;
          await latest.current.undoLast();
          done.delete(back.id);
          last = undefined;
          await say(undoneText(back));
          retry = back; // the row in hand is read again after it
        } else {
          await latest.current.choose(card.id, action.choice, action.text);
          await sleep(50);
          if (latest.current.undo?.id !== card.id) {
            await say("That did not go through. Use the screen.");
            retry = card;
            continue;
          }
          done.add(card.id);
          last = { card, at: Date.now() };
          await say(chosenText(action.choice as Choice, card));
        }
      }
    } finally {
      if (alive()) setPhase("idle");
    }

  }, []);

  return { phase, line, heard, problem, start, stop, queue: decisions.queue, running: phase !== "idle" };
}
