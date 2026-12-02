import { url } from "../base.js";
import type { Metrics } from "@founderos/contract";
import { Orb } from "./Orb.js";
import { headline, orbLabel, type OrbState } from "./orbState.js";
import type { BffStatus } from "./Header.js";
import { PushToggle } from "./PushToggle.js";

/** Home: the conversation, a fixed answer slot, and the orb. Until T-11 the orb only opens Ask. */
export function Home({ metrics, status, waiting, orbState = "idle" }: { metrics: Metrics | null; status: BffStatus; waiting?: number | null; orbState?: OrbState }) {
  const down = status === "down" && !metrics;
  const title = metrics ? headline(waiting ?? metrics.waiting) : down ? "Can't reach the backend." : "Checking in.";
  return (
    <main className="home">
      <section className="home__talk" aria-live="polite">
        <h1 className="home__headline" data-testid="headline">{title}</h1>
        {metrics && <p className="home__detail" data-testid="metrics">{metrics.summary}</p>}
        {down && <p className="home__detail">Reload once the BFF is back.</p>}
      </section>
      <div className="home__slot" data-testid="answer-slot" />
      <div className="home__orb">
        <Orb state={orbState} onClick={() => window.location.assign(url("/ask"))} />
      </div>
      <p className="home__label" data-testid="orb-label" aria-live="polite">{orbLabel(orbState)}</p>
      <PushToggle />
    </main>
  );
}
