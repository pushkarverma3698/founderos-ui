import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Dossier, Startup } from "@founderos/contract";
import { dateText, factGroups, hostOf, isWebUrl, metaText, tagOf } from "./model.js";

function Out({ href, children, testid }: { href: string; children: ReactNode; testid?: string }) {
  return <a href={href} target="_blank" rel="noreferrer" data-testid={testid}>{children}</a>;
}

function Source({ href }: { href: string }) {
  return <Out href={href}><span className="su-src">{hostOf(href)}</span></Out>;
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="su-part">
      <h2 className="su-part__title">{title}</h2>
      {children}
    </section>
  );
}

/** The message he sends himself. Nothing is sent from here. */
function Draft({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      // allow-failopen: no clipboard permission; the button says so and the text can be selected
      setState("failed");
    }
  }
  return (
    <Part title="Message to send">
      <p className="su-draft" data-testid="startup-draft">{text}</p>
      <button type="button" className="su-copy" data-testid="copy-draft" onClick={() => void copy()}>
        <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Can't copy. Select the text." : "Copy message"}</span>
      </button>
    </Part>
  );
}

function DossierParts({ d }: { d: Dossier }) {
  return (
    <>
      {d.draft && <Draft text={d.draft} />}
      {d.people.length > 0 && (
        <Part title="People">
          <ul className="su-list">
            {d.people.map((p, i) => (
              <li key={`${i} ${p.name}-${p.role}`} data-testid="startup-person">
                <strong>{p.name}</strong>, {p.role} <span className="su-links"><Out href={p.search}>Find on LinkedIn</Out> <Source href={p.source} /></span>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {d.contact && <Part title="Who to write to"><p>{d.contact.text} <Source href={d.contact.source} /></p></Part>}
      {d.need && <Part title="What they need"><p>{d.need.text} <Source href={d.need.source} /></p></Part>}
      {(d.roles.length > 0 || d.other_roles > 0) && (
        <Part title="Open roles">
          <ul className="su-list">
            {d.roles.map((r, i) => <li key={`${i} ${r.url}`}><Out href={r.url} testid="startup-role">{r.title}</Out>{r.location ? `, ${r.location}` : ""}</li>)}
            {d.other_roles > 0 && <li>{d.other_roles} other {d.other_roles === 1 ? "role" : "roles"} outside your field</li>}
          </ul>
        </Part>
      )}
      {factGroups(d).map((g) => (
        <Part key={g.label} title={g.label}>
          <ul className="su-list">{g.facts.map((f, i) => <li key={`${i} ${f.text}`} data-testid="startup-fact">{f.text} <Source href={f.source} /></li>)}</ul>
        </Part>
      ))}
      {d.news.length > 0 && (
        <Part title="News"><ul className="su-list">{d.news.map((n, i) => <li key={`${i} ${n.url}`}><Out href={n.url}>{n.title}</Out></li>)}</ul></Part>
      )}
    </>
  );
}

export function Detail({ startup: s, onClose }: { startup: Startup; onClose: () => void }) {
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => top.current?.focus(), [s.id]);
  const d = s.dossier;
  const tag = tagOf(s);
  return (
    <article className="su-detail" data-testid="startup-detail" data-id={s.id}>
      <button type="button" className="su-back" data-testid="startup-back" onClick={onClose}>← All startups</button>
      <h1 className="su-detail__name" ref={top} tabIndex={-1}>{s.company}</h1>
      <p className="su-meta">{metaText(s)} <span className="su-tag" data-tone={tag.tone}>{tag.text}</span></p>
      <p className="su-lead">{d?.builds?.text ?? s.what_it_does ?? "What it builds is not known yet."}</p>
      <p className="su-links">
        {d?.website && <Out href={isWebUrl(d.website.text) ? d.website.text : d.website.source} testid="startup-website">{d.website.guessed ? "Website (found by name, check it)" : "Website"}</Out>}
        {isWebUrl(s.article_url) && <Out href={s.article_url}>Funding article</Out>}
      </p>
      <Part title={s.verdict === "skip" ? "Why it was skipped" : "Why it is on your list"}><p>{s.reason}</p></Part>
      {d ? <DossierParts d={d} /> : <p className="su-note" data-testid="startup-undug">Not researched yet. Send /startup {s.company} to FounderOS in Telegram to research it now.</p>}
      {d && <p className="su-note">Researched {dateText(d.researched_at)}. Mark it sent or replied in Telegram.</p>}
    </article>
  );
}
