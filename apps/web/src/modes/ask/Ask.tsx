import { url } from "../../base.js";
import { useState } from "react";
import { IdeaCreatedSchema, IdeaPreviewSchema, RoutineStartSchema } from "@founderos/contract";
import type { IdeaCreated, IdeaPreview, IdeaType, RoutineStart } from "@founderos/contract";
import { Orb } from "../../components/Orb.js";
import { voiceLabel } from "../../components/orbState.js";
import { useVoice } from "../../voice/useVoice.js";
import "./ask.css";

const TYPES: IdeaType[] = ["feature", "bug", "improvement", "chore"];

async function send<T>(path: string, body: unknown, parse: (v: unknown) => T): Promise<T> {
  const res = await fetch(url(path), { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json: unknown = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof json === "object" && json !== null && "error" in json ? String(json.error) : `request failed (${res.status})`);
  return parse(json);
}

/** Ask mode: type an idea, check the card, file it, optionally start the project's routine. The orb dictates the idea into the box. */
export function Ask() {
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<IdeaPreview>();
  const [created, setCreated] = useState<IdeaCreated>();
  const [started, setStarted] = useState<RoutineStart>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const voice = useVoice((said) => {
    setText(said);
    setDraft(undefined);
    setCreated(undefined);
    setStarted(undefined);
  });

  async function run(step: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(undefined);
    try {
      await step();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const preview = () => run(async () => {
    setDraft(await send("/api/ideas/preview", { text }, (v) => IdeaPreviewSchema.parse(v)));
    setCreated(undefined);
    setStarted(undefined);
  });
  const file = (d: IdeaPreview) => run(async () => {
    setCreated(await send("/api/ideas", { projectId: d.projectId, type: d.type, card: d.card }, (v) => IdeaCreatedSchema.parse(v)));
  });
  const build = (projectId: string) => run(async () => {
    setStarted(await send(`/api/routines/${encodeURIComponent(projectId)}/start`, undefined, (v) => RoutineStartSchema.parse(v)));
  });
  const edit = (patch: Partial<IdeaPreview> | { card: Partial<IdeaPreview["card"]> }) =>
    setDraft((d) => (d ? { ...d, ...patch, card: { ...d.card, ...("card" in patch ? patch.card : {}) } } : d));

  return (
    <main className="stage ask">
      <section className="card ask__card" data-testid="ask">
        <p className="card__eyebrow">Ask</p>
        <h1 className="card__title">New idea</h1>
        {voice.supported && (
          <div className="ask__orb">
            <Orb state={voice.state} onClick={() => void voice.tap()} />
            <p className="home__label" data-testid="orb-label" aria-live="polite">{voice.problem ?? voiceLabel(voice.state)}</p>
          </div>
        )}
        <label className="ask__label" htmlFor="idea-text">What should get built?</label>
        <textarea id="idea-text" data-testid="idea-text" className="ask__field" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="button" className="ask__btn" data-testid="preview" disabled={busy || !text.trim()} onClick={() => void preview()}>Preview</button>

        {draft && (
          <div className="ask__preview" data-testid="draft">
            {!draft.matched && <p className="ask__note">No project matched. Pick one.</p>}
            <label className="ask__label" htmlFor="idea-project">Project</label>
            <select id="idea-project" data-testid="project" className="ask__field" value={draft.projectId} onChange={(e) => edit({ projectId: e.target.value })}>
              {draft.projects.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <label className="ask__label" htmlFor="idea-type">Type</label>
            <select id="idea-type" data-testid="type" className="ask__field" value={draft.type} onChange={(e) => edit({ type: e.target.value as IdeaType })}>
              {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <label className="ask__label" htmlFor="idea-title">Title</label>
            <input id="idea-title" data-testid="title" className="ask__field" value={draft.card.title} onChange={(e) => edit({ card: { title: e.target.value } })} />
            <label className="ask__label" htmlFor="idea-why">Why</label>
            <textarea id="idea-why" data-testid="why" className="ask__field" rows={3} value={draft.card.why} onChange={(e) => edit({ card: { why: e.target.value } })} />
            <label className="ask__label" htmlFor="idea-done">Done when</label>
            <textarea id="idea-done" data-testid="done-when" className="ask__field" rows={2} value={draft.card.doneWhen} onChange={(e) => edit({ card: { doneWhen: e.target.value } })} />
            {!created && <button type="button" className="ask__btn" data-testid="file-it" disabled={busy || !draft.card.title.trim()} onClick={() => void file(draft)}>File it</button>}
          </div>
        )}

        {created && (
          <div className="ask__done" data-testid="created">
            <p>
              Filed <strong data-testid="card-id">{created.cardId}</strong> in {created.projectId}
              {created.url && <> · <a href={created.url} target="_blank" rel="noreferrer" data-testid="card-link">open tracker</a></>}
            </p>
            {!started && <button type="button" className="ask__btn" data-testid="build-now" disabled={busy} onClick={() => void build(created.projectId)}>Build now</button>}
          </div>
        )}

        {started && (
          <p className="ask__done" data-testid="started">
            {started.state === "started" ? "Started" : "Already running"} · <a href={started.watchUrl} data-testid="watch-link">Watch {started.projectId}</a>
          </p>
        )}
        {error && <p className="ask__error" role="alert" data-testid="error">{error}</p>}
      </section>
    </main>
  );
}
