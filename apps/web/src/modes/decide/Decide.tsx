import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Orb } from "../../components/Orb.js";
import { voiceLabel } from "../../components/orbState.js";
import { parseIntent, type Need } from "@founderos/contract";
import { useVoice } from "../../voice/useVoice.js";
import { keysBlocked } from "../../components/paletteModel.js";
import { url } from "../../base.js";
import { detailLines, linkHref, swipeChoice } from "./describe.js";
import { Approvals } from "./Approvals.js";
import { NeedsRows } from "./NeedsRows.js";
import { AutoBatch } from "./AutoBatch.js";
import { DetailLine } from "./DetailLine.js";
import { TodoBody } from "./TodoBody.js";
import { decideVoice } from "./voiceIntent.js";
import type { Choice, UndoState, useDecisions } from "./useDecisions.js";
import "./decide.css";

type State = ReturnType<typeof useDecisions>;

function UndoBar({ undo, onUndo, onExpire }: { undo: UndoState; onUndo: () => void; onExpire: () => void }) {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((undo.commitAt - Date.now()) / 1000)));
  useEffect(() => {
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((undo.commitAt - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) onExpire();
    }, 250);
    return () => clearInterval(t);
  }, [undo, onExpire]);
  const word = { default: "Took the default", later: "Snoozed for 4 h", answer: "Answer sent", done: "Marked done", cant: "Noted: can't do it" }[undo.choice];
  return (
    <div className="decide__undo" data-testid="undo-bar" role="status">
      <span>{word}</span>
      <button type="button" data-testid="undo" onClick={onUndo}>Undo · {left}s</button>
    </div>
  );
}

type Batch = { auto: readonly Need[]; onHold: () => void; onDone: () => void };

/**
 * Decide mode: one waiting decision in the conversation, three buttons in the answer slot, a 10 s undo.
 * Decisions the assistant settles itself (`batch.auto`) are not cards: they are one "I'll do these" line he can hold.
 */
export function Decide({ state, needs = [], batch }: { state: State; needs?: readonly Need[]; batch?: Batch }) {
  const { queued, offline, undo, error, choose, undoLast, clearUndo } = state;
  const autoIds = new Set((batch?.auto ?? []).map((n) => n.id));
  const queue = state.queue?.filter((d) => !autoIds.has(d.id)) ?? null;
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const start = useRef<{ x: number; y: number } | undefined>(undefined);
  const card = queue?.[0];
  const id = card?.id;

  useEffect(() => {
    setTyping(false);
    setText("");
  }, [id]);

  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (keysBlocked(e)) return;
      if (card?.kind === "todo") {
        if (e.key === "1") void choose(id, "done");
        else if (e.key === "2" || e.key === "l") void choose(id, "later");
        else if (e.key === "3") void choose(id, "cant");
        else if (e.key === "4" && card.default) void choose(id, "default");
        else if (e.key === "r") setTyping(true);
        else if (e.key === "u" && undo) void undoLast();
        return;
      }
      if (e.key === "1" && card?.default) void choose(id, "default");
      else if (e.key === "2") setTyping(true);
      else if (e.key === "3" || e.key === "l") void choose(id, "later");
      else if (e.key === "y" && card?.default) void choose(id, "default");
      else if (e.key === "u" && undo) void undoLast();
      else if (e.key === "/") {
        e.preventDefault();
        window.location.assign(url("/ask"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, card, choose, undo, undoLast]);

  const onDown = (e: PointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: PointerEvent) => {
    const s = start.current;
    start.current = undefined;
    if (!s || !card || typing) return;
    const c = swipeChoice(card, e.clientX - s.x, e.clientY - s.y);
    if (c) void choose(card.id, c as Choice);
  };

  const voice = useVoice(async (said) => {
    if (batch && batch.auto.length > 0 && /^\s*(stop|hold|wait)\b/i.test(said)) {
      batch.onHold();
      return "Held. They are in your queue.";
    }
    const action = decideVoice(card, parseIntent(said), undo !== undefined, Date.now());
    if (action.kind === "say") return action.text;
    if (action.kind === "undo") await undoLast();
    else await choose(card!.id, action.choice, action.text);
  });

  const now = Date.now();
  return (
    <main className="home decide" data-testid="decide">
      <section className="home__talk decide__talk" aria-live="polite" onPointerDown={onDown} onPointerUp={onUp}>
        {queue === null ? (
          <h1 className="home__headline">Checking in.</h1>
        ) : card ? (
          <>
            <h1 className="home__headline" data-testid="question" key={card.id}>{card.kind === "todo" ? card.title : card.question}</h1>
            {card.kind === "todo" && <TodoBody card={card} now={now} />}
            {card.kind !== "todo" && detailLines(card, now).map((l, i) => (
              <p className="home__detail" data-testid={i === 0 ? "card-meta" : i === 1 ? "card-default" : "card-why"} key={i}><DetailLine line={l} href={linkHref(card)} /></p>
            ))}
          </>
        ) : (
          <h1 className="home__headline" data-testid="empty">Nothing needs you</h1>
        )}
        {voice.heard && <p className="home__detail" data-testid="heard">You said “{voice.heard}”</p>}
        {(error ?? voice.problem) && <p className="home__detail decide__error" role="alert">{error ?? voice.problem}</p>}
      </section>
      {batch && <AutoBatch auto={batch.auto} onHold={batch.onHold} onDone={batch.onDone} />}
      <Approvals />
      <NeedsRows needs={needs} />
      {(queued > 0 || offline) && (
        <p className="home__detail decide__queued" data-testid="queued" role="status">
          {queued > 0 ? `${queued} queued · sends when you are back online` : "Offline · showing the last state"}
        </p>
      )}
      <div className="home__slot decide__slot" data-testid="answer-slot">
        {card && card.kind === "todo" && !typing && (
          <>
            <button type="button" data-testid="todo-done" onClick={() => void choose(card.id, "done")}>I did it</button>
            <button type="button" data-testid="todo-later" onClick={() => void choose(card.id, "later")}>Later</button>
            <button type="button" data-testid="todo-cant" onClick={() => void choose(card.id, "cant")}>Can't</button>
            {card.default && <button type="button" data-testid="take-default" onClick={() => void choose(card.id, "default")}>Take default</button>}
            <button type="button" data-testid="todo-reply" onClick={() => setTyping(true)}>Reply</button>
          </>
        )}
        {card && card.kind !== "todo" && !typing && (
          <>
            <button type="button" data-testid="take-default" disabled={!card.default} onClick={() => void choose(card.id, "default")}>
              <kbd>1</kbd> Take default
            </button>
            <button type="button" data-testid="answer" onClick={() => setTyping(true)}><kbd>2</kbd> Answer</button>
            <button type="button" data-testid="later" onClick={() => void choose(card.id, "later")}><kbd>3</kbd> Later</button>
          </>
        )}
        {card && typing && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) void choose(card.id, "answer", text.trim());
            }}
          >
            {card.kind === "todo" && <p className="home__detail" data-testid="todo-no-keys">A result, an address or a choice. Never a key: keys go where the steps say.</p>}
            <input data-testid="answer-text" aria-label="Your answer" value={text} autoFocus onChange={(e) => setText(e.target.value)} />
            <button type="submit" data-testid="answer-send" disabled={!text.trim()}>Send</button>
            <button type="button" onClick={() => setTyping(false)}>Back</button>
          </form>
        )}
      </div>
      {voice.supported && (
        <div className="home__orb decide__orb">
          <Orb state={voice.state} onClick={() => void voice.tap()} />
        </div>
      )}
      {voice.supported && <p className="home__label" data-testid="orb-label" aria-live="polite">{voiceLabel(voice.state)}</p>}
      <div className="decide__bottom">{undo && <UndoBar undo={undo} onUndo={() => void undoLast()} onExpire={clearUndo} />}</div>
    </main>
  );
}
