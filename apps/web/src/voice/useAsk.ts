import { useCallback, useRef, useState } from "react";
import { AskReplySchema, type AskReply } from "@founderos/contract";
import { url } from "../base.js";
import { addTurn, emptyThread, historyOf } from "./thread.js";

export type Exchange = { said: string; reply: AskReply };

/**
 * Everything he says or types goes to POST /api/ask: no phrase matching here. The thread lives in memory and is dropped after
 * 10 minutes idle. `ask` resolves to the text to speak.
 */
export function useAsk() {
  const thread = useRef(emptyThread);
  const pending = useRef<string | undefined>(undefined);
  const [last, setLast] = useState<Exchange>();

  const ask = useCallback(async (said: string): Promise<string> => {
    const now = Date.now();
    let reply: AskReply;
    try {
      const res = await fetch(url("/api/ask"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: said, history: historyOf(thread.current, now), pending: pending.current }),
      });
      reply = AskReplySchema.parse(await res.json());
    } catch {
      // allow-failopen: an unreachable BFF becomes a spoken line, so the orb never goes silent
      reply = { text: "I couldn't reach the server." };
    }
    // The card the orb just read back waits for his next line; any reply without one means it ran, was dropped or never existed.
    pending.current = reply.card?.cardId;
    thread.current = addTurn(addTurn(thread.current, { role: "user", text: said }, now), { role: "assistant", text: reply.text }, Date.now());
    setLast({ said, reply });
    return reply.text;
  }, []);

  const hasPending = useCallback(() => pending.current !== undefined, []);

  return { ask, last, hasPending };
}
