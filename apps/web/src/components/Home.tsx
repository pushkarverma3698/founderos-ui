import { useState } from "react";
import { url } from "../base.js";
import type { Metrics } from "@founderos/contract";
import { useAsk } from "../voice/useAsk.js";
import { useVoice } from "../voice/useVoice.js";
import { ConfirmCard } from "./ConfirmCard.js";
import { Orb } from "./Orb.js";
import { headline, orbLabel, voiceLabel } from "./orbState.js";
import type { BffStatus } from "./Header.js";
import { PushToggle } from "./PushToggle.js";
import "./home-ask.css";

/** Home: the headline, the orb's last exchange, and the orb. He says or types anything; whatever /api/ask returns is shown and spoken. */
export function Home({ metrics, status, waiting }: { metrics: Metrics | null; status: BffStatus; waiting?: number | null }) {
  const down = status === "down" && !metrics;
  const title = metrics ? headline(waiting ?? metrics.waiting) : down ? "Can't reach the backend." : "Checking in.";
  const { ask, last, hasPending } = useAsk();
  const voice = useVoice(ask, hasPending);
  const [typed, setTyped] = useState("");
  const [typing, setTyping] = useState(false);

  const send = async () => {
    const said = typed.trim();
    if (!said || typing) return;
    setTyped("");
    voice.hush(); // typing takes over from any spoken turn, including an auto-listen for a yes or no
    setTyping(true);
    let reply: string | void;
    try {
      reply = await ask(said);
    } finally {
      setTyping(false);
    }
    // The reply is spoken (and may listen for a yes) without holding the text box.
    void voice.say(reply ?? "");
  };
  const state = typing ? "thinking" : voice.state;

  return (
    <main className="home">
      <section className="home__talk" aria-live="polite">
        <h1 className="home__headline" data-testid="headline">{title}</h1>
        {metrics && <p className="home__detail" data-testid="metrics">{metrics.summary}</p>}
        {down && <p className="home__detail">Reload once the BFF is back.</p>}
      </section>
      <div className="home__slot" data-testid="answer-slot" aria-live="polite">
        {last && (
          <>
            <p className="home__said" data-testid="os-head">{last.said}</p>
            <p className="home__reply" data-testid="os-last">{last.reply.text}</p>
          </>
        )}
      </div>
      {last?.reply.card && <ConfirmCard key={last.reply.card.cardId} card={last.reply.card.card} cardId={last.reply.card.cardId} />}
      <div className="home__orb">
        <Orb state={state} onClick={() => (voice.supported ? void voice.tap() : window.location.assign(url("/ask")))} />
      </div>
      <p className="home__label" data-testid="orb-label" aria-live="polite">{voice.problem ?? (voice.supported ? voiceLabel(state) : orbLabel(state))}</p>
      <form className="home__type" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input className="ask__field" data-testid="say-input" aria-label="Type to the orb" placeholder="Or type here" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <button type="submit" className="ask__btn" data-testid="say-send" disabled={typing || !typed.trim()}>Send</button>
      </form>
      <PushToggle />
    </main>
  );
}
