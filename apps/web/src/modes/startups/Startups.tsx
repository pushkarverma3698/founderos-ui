import { useState } from "react";
import { Detail } from "./Detail.js";
import { FILTERS, countOf, dossierText, metaText, tagOf, visible, type FilterId } from "./model.js";
import { useOpenId, useStartups } from "./useStartups.js";
import "./startups.css";

/** Startups: every funded startup FounderOS found, searchable, with the full dossier behind each row. Read only. */
export function Startups() {
  const { list, error, reload } = useStartups();
  const { id, open, close } = useOpenId();
  const [filter, setFilter] = useState<FilterId>("todo");
  const [query, setQuery] = useState("");
  const all = list?.startups ?? [];
  const searching = query.trim() !== "";
  const rows = visible(all, filter, query);
  const chosen = id ? all.find((s) => s.id === id) : undefined;

  if (!list) {
    return (
      <main className="su" data-testid="startups">
        <h1 className="su__title">Startups</h1>
        {error ? <p className="su-note" data-testid="startups-error">Can't load the startups. <button type="button" className="su-copy" onClick={reload}>Try again</button></p> : <p className="su-note">Loading startups.</p>}
      </main>
    );
  }
  if (chosen) return <main className="su" data-testid="startups"><Detail startup={chosen} onClose={close} /></main>;

  return (
    <main className="su" data-testid="startups">
      <h1 className="su__title">Startups</h1>
      {list.note && <p className="su-note" data-testid="startups-note">{list.note}</p>}
      {id && <p className="su-note" data-testid="startup-missing">That startup is no longer on the list.</p>}
      <input type="search" className="su__search" data-testid="startups-search" aria-label="Search startups" placeholder="Company, country, person or tech" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="su__chips" role="group" aria-label="Filter">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className="su__chip" data-testid={`filter-${f.id}`} aria-pressed={!searching && filter === f.id} onClick={() => { setFilter(f.id); setQuery(""); }}>
            {f.label} <span className="su__n">{countOf(all, f.id)}</span>
          </button>
        ))}
      </div>
      <p className="su__count" data-testid="startups-count" aria-live="polite">{searching ? `${rows.length} found in all ${all.length}` : `${rows.length} of ${all.length}`}</p>
      {rows.length === 0 && all.length > 0 && <p className="su-note">{searching ? "No startup matches. To look one up, send /startup and its name to FounderOS in Telegram." : "Nothing here right now."}</p>}
      <ul className="su__rows">
        {rows.map((s) => {
          const tag = tagOf(s);
          return (
            <li key={s.id}>
              <button type="button" className="su-row" data-testid="startup-row" onClick={() => open(s.id)}>
                <span className="su-row__top"><span className="su-row__name">{s.company}</span><span className="su-tag" data-tone={tag.tone}>{tag.text}</span></span>
                <span className="su-meta">{metaText(s)}</span>
                {(s.dossier?.builds?.text ?? s.what_it_does) && <span className="su-row__what">{s.dossier?.builds?.text ?? s.what_it_does}</span>}
                {s.dossier && <span className="su-meta">{dossierText(s.dossier)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
