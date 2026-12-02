import { useCallback, useEffect, useRef, useState } from "react";
import { BriefSchema, SeenSchema, type Brief as BriefData } from "@founderos/contract";
import { Orb } from "../../components/Orb.js";
import type { OrbState } from "../../components/orbState.js";
import { briefOrbLabel, emptyText, spokenBrief } from "./briefText.js";
import "./brief.css";

const canSpeak = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

/** Brief mode: what moved since he last marked it seen. The orb reads it aloud; Mark seen moves "since". */
export function Brief() {
  const [brief, setBrief] = useState<BriefData>();
  const [error, setError] = useState<string>();
  const [orb, setOrb] = useState<OrbState>("idle");
  const [marking, setMarking] = useState(false);
  const speakable = canSpeak();
  const spokenOnce = useRef(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/brief");
      if (!res.ok) throw new Error(`brief failed (${res.status})`);
      setBrief(BriefSchema.parse(await res.json()));
      setError(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      if (canSpeak()) window.speechSynthesis.cancel();
    };
  }, [load]);

  function toggleSpeech(): void {
    if (!brief || !speakable) return;
    if (orb === "speaking") {
      spokenOnce.current += 1;
      window.speechSynthesis.cancel();
      setOrb("idle");
      return;
    }
    const run = ++spokenOnce.current;
    const utterance = new SpeechSynthesisUtterance(spokenBrief(brief));
    const done = (): void => {
      if (spokenOnce.current === run) setOrb("idle");
    };
    utterance.onend = done;
    utterance.onerror = done;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setOrb("speaking");
  }

  async function markSeen(): Promise<void> {
    if (!brief) return;
    setMarking(true);
    try {
      const res = await fetch("/api/brief/seen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ at: brief.generatedAt }) });
      if (!res.ok) throw new Error(`mark seen failed (${res.status})`);
      SeenSchema.parse(await res.json());
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMarking(false);
    }
  }

  const empty = brief !== undefined && brief.projects.length === 0;
  return (
    <main className="home brief">
      <section className="home__talk brief__talk" aria-live="polite" tabIndex={0} aria-label="Brief">
        {!brief && !error && <h1 className="home__headline">Checking in.</h1>}
        {error && <h1 className="home__headline" data-testid="brief-error">Can't load the brief.</h1>}
        {error && <p className="home__detail">{error}</p>}
        {empty && <h1 className="home__headline" data-testid="brief-empty">{emptyText(brief.since)}</h1>}
        {brief && !empty && (
          <>
            <p className="brief__since" data-testid="brief-since">Since {new Date(brief.since).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit", hour12: true })}</p>
            <ul className="brief__list">
              {brief.projects.map((p) => (
                <li key={p.projectId} className="brief__item" data-testid="brief-project" data-ci={p.ciState}>
                  <h2 className="brief__headline" data-testid="brief-headline">{p.headline ?? p.name}</h2>
                  {p.detail && <p className="brief__detail">{p.detail}</p>}
                  <p className="brief__links">
                    {p.lines
                      .filter((l, i, all) => l.href && (l.kind !== "decision" || all.findIndex((x) => x.kind === "decision") === i))
                      .map((l, i) => (
                        <a key={`${l.href}-${i}`} href={l.href} data-testid={l.kind === "decision" ? "decide-link" : "pr-link"} {...(l.kind === "merged" ? { target: "_blank", rel: "noreferrer" } : {})}>
                          {l.kind === "decision" ? "Open in Decide" : l.text.replace(/^Merged /, "")}
                        </a>
                      ))}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <div className="home__slot brief__slot" data-testid="answer-slot">
        <button type="button" className="brief__seen" data-testid="mark-seen" disabled={!brief || marking} onClick={() => void markSeen()}>
          Mark seen
        </button>
      </div>
      <div className="home__orb">
        <Orb state={orb} onClick={toggleSpeech} />
      </div>
      <p className="home__label" data-testid="orb-label" aria-live="polite">{briefOrbLabel(orb, speakable)}</p>
    </main>
  );
}
