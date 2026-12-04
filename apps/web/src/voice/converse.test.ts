import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACK, ACK_AFTER_MS, converse, LISTEN_CAP_MS, MISSED, speakCapped, type Deps } from "./converse.js";
import type { Listening } from "./listen.js";

const heardOnce = (text: string): Listening => ({ done: Promise.resolve(text), stop: () => {}, cancel: () => {} });

function rig(transcripts: string[], replies: string[], pendingAfter: boolean[]) {
  const spoken: string[] = [];
  const handled: string[] = [];
  const states: string[] = [];
  let listens = 0;
  let pending = false;
  const d: Deps = {
    listen: () => (listens < transcripts.length ? heardOnce(transcripts[listens++] as string) : undefined),
    speak: async (t) => void spoken.push(t),
    stopSpeaking: () => {},
    onHeard: (said) => {
      handled.push(said);
      pending = pendingAfter[handled.length - 1] ?? false;
      return replies[handled.length - 1];
    },
    hasPending: () => pending,
    alive: () => true,
    setState: (s) => void states.push(s),
    setHeard: () => {},
    setProblem: () => {},
    setSession: () => {},
  };
  return { d, spoken, handled, states, listens: () => listens };
}

describe("converse", () => {
  it("listens by itself once after a confirm card is read back, and a heard no ends it without a third listen", async () => {
    const r = rig(["merge it", "no"], ["Merge PR 5? Yes or no.", "Okay, dropped."], [true, false]);
    await converse(r.d);
    expect(r.handled).toEqual(["merge it", "no"]);
    expect(r.spoken).toEqual(["Merge PR 5? Yes or no.", "Okay, dropped."]);
    expect(r.listens()).toBe(2);
    expect(r.states.at(-1)).toBe("idle");
  });

  it("auto-listens at most once even if the card is still pending", async () => {
    const r = rig(["a", "b", "c"], ["q1", "q2", "q3"], [true, true, true]);
    await converse(r.d);
    expect(r.handled).toEqual(["a", "b"]);
    expect(r.listens()).toBe(2);
  });

  it("empty transcript says I didn't catch that, listens once more, then goes idle", async () => {
    const r = rig(["", ""], [], []);
    await converse(r.d);
    expect(r.spoken).toEqual([MISSED]);
    expect(r.handled).toEqual([]);
    expect(r.listens()).toBe(2);
    expect(r.states.at(-1)).toBe("idle");
  });

  it("an answer on the retry is handled", async () => {
    const r = rig(["", "no"], ["Dropped."], [false]);
    await converse(r.d);
    expect(r.handled).toEqual(["no"]);
    expect(r.spoken).toEqual([MISSED, "Dropped."]);
  });

  it("a typed reply with a pending card is spoken, then listened for", async () => {
    const r = rig(["yes"], ["Done."], [false]);
    r.d.hasPending = () => true;
    await converse(r.d, "Merge PR 5? Yes or no.");
    expect(r.spoken).toEqual(["Merge PR 5? Yes or no.", "Done."]);
    expect(r.handled).toEqual(["yes"]);
  });

  it("a blocked mic shows the problem and does not say I didn't catch that or listen again", async () => {
    const r = rig([], [], []);
    let listens = 0;
    const problems: (string | undefined)[] = [];
    r.d.setProblem = (p) => void problems.push(p);
    r.d.listen = () => {
      listens++;
      return { done: Promise.reject(new Error("not-allowed")), stop: () => {}, cancel: () => {} };
    };
    await converse(r.d);
    expect(listens).toBe(1);
    expect(r.spoken).toEqual([]);
    expect(problems.at(-1)).toBe("The mic is blocked.");
    expect(r.states.at(-1)).toBe("idle");
  });

  describe("time caps", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("a speak that never ends does not hang", async () => {
      const stop = vi.fn();
      let done = false;
      void speakCapped({ speak: () => new Promise(() => {}), stopSpeaking: stop }, "hi").then(() => (done = true));
      await vi.advanceTimersByTimeAsync(7_000);
      expect(done).toBe(true);
      expect(stop).toHaveBeenCalled();
    });

    it("a listen that never ends is cancelled and treated as nothing heard", async () => {
      const cancel = vi.fn();
      const r = rig([], [], []);
      r.d.listen = () => ({ done: new Promise<string>(() => {}), stop: () => {}, cancel });
      const run = converse(r.d);
      await vi.advanceTimersByTimeAsync(LISTEN_CAP_MS * 3);
      await run;
      expect(cancel).toHaveBeenCalledTimes(2);
      expect(r.handled).toEqual([]);
    });
  });
});

describe("converse acknowledgement (T-61)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function slowRig(replyMs: number, pendingAfter = false) {
    const spoken: { t: string; at: number }[] = [];
    const states: string[] = [];
    const start = Date.now();
    let listens = 0;
    const d: Deps = {
      listen: () => (listens++ === 0 ? heardOnce("what needs me today") : undefined),
      speak: async (t) => void spoken.push({ t, at: Date.now() - start }),
      stopSpeaking: () => {},
      onHeard: () => new Promise((r) => setTimeout(() => r("Two things."), replyMs)),
      hasPending: () => pendingAfter,
      alive: () => true,
      setState: (st) => void states.push(st),
      setHeard: () => {},
      setProblem: () => {},
      setSession: () => {},
    };
    return { d, spoken, states, listens: () => listens };
  }

  it("slow reply: ack at 1.5 s (first audio well under 3 s), then the reply", async () => {
    const r = slowRig(20_000);
    const p = converse(r.d);
    await vi.advanceTimersByTimeAsync(20_000);
    await p;
    expect(r.spoken.map((s) => s.t)).toEqual([ACK, "Two things."]);
    expect(r.spoken[0]?.at).toBe(ACK_AFTER_MS);
    expect(r.spoken[0]?.at).toBeLessThan(3_000);
    // thinking -> ack speaking -> thinking while the reply is on its way -> speaking the reply
    expect(r.states.slice(r.states.indexOf("thinking"), r.states.indexOf("thinking") + 4)).toEqual(["thinking", "speaking", "thinking", "speaking"]);
  });

  it("fast reply: no ack, first audio at reply time", async () => {
    const r = slowRig(400);
    const p = converse(r.d);
    await vi.advanceTimersByTimeAsync(5_000);
    await p;
    expect(r.spoken.map((s) => s.t)).toEqual(["Two things."]);
    expect(r.spoken[0]?.at).toBe(400);
  });

  it("the ack does not trigger auto-listen; the real reply with a pending card does, once", async () => {
    const r = slowRig(5_000);
    const p = converse(r.d);
    await vi.advanceTimersByTimeAsync(1_600);
    expect(r.listens()).toBe(1);
    await vi.advanceTimersByTimeAsync(10_000);
    await p;
    expect(r.listens()).toBe(1);
    const q = slowRig(5_000, true);
    const p2 = converse(q.d);
    await vi.advanceTimersByTimeAsync(20_000);
    await p2;
    expect(q.listens()).toBe(2);
  });
});
