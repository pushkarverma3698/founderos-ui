import { url } from "../../base.js";
import { useEffect, useRef } from "react";
import type { ProjectFacts } from "./model.js";
import { ReleaseBlock } from "./ReleaseBlock.js";

const when = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** A project's runs, merged PRs and waiting decisions. Decisions link into Decide. */
export function Sheet({ facts, onClose }: { facts: ProjectFacts; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const on = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [onClose]);
  const { project, running, waiting, recentRuns, merged } = facts;
  return (
    <div className="wsheet__backdrop" onClick={onClose}>
      <section className="wsheet" role="dialog" aria-modal="true" aria-label={project.name} data-testid="sheet" data-project={project.id} onClick={(e) => e.stopPropagation()}>
        <header className="wsheet__head">
          <h2>{project.name}</h2>
          <span className="wtag" data-ci={project.ciState}>CI {project.ciState}</span>
          <button type="button" ref={close} className="wsheet__close" onClick={onClose} data-testid="sheet-close">Close</button>
        </header>
        <p className="wsheet__sum">{running.length} running · {waiting.length} waiting · {merged.length} recent merges</p>

        <ReleaseBlock project={project} />

        <h3>Decisions</h3>
        {waiting.length === 0 ? <p className="wsheet__none">Nothing waiting on you.</p> : (
          <ul>
            {waiting.map((d) => (
              <li key={d.id}>
                <a href={url("/decide")} data-testid="decide-link">{d.title}</a>
                <span>{d.taskId}</span>
              </li>
            ))}
          </ul>
        )}

        <h3>Runs</h3>
        {recentRuns.length === 0 ? <p className="wsheet__none">No runs yet.</p> : (
          <ul>
            {recentRuns.map((r) => (
              <li key={r.id} data-state={r.state}>
                <span>{r.routine}</span>
                <span className="wsheet__state">{r.state} · {when(r.startedAt)}</span>
              </li>
            ))}
          </ul>
        )}

        <h3>Merged PRs</h3>
        {merged.length === 0 ? <p className="wsheet__none">No merges yet.</p> : (
          <ul>
            {merged.map((m) => (
              <li key={m.pr.number}>
                <a href={m.pr.url} target="_blank" rel="noreferrer">#{m.pr.number} {m.pr.title}</a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
