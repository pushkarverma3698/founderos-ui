import { useEffect, useMemo, useRef, useState } from "react";
import { CommandListSchema, CommandResultSchema, ConfirmResultSchema, TAP_HEADER, type CommandInfo, type TapCard } from "@founderos/contract";
import { url } from "../base.js";
import { entriesFor, type Entry } from "./paletteModel.js";
import "./palette.css";

type Shown = { text: string; link?: string } | { card: TapCard; cardId?: string };

function summarize(data: unknown): string {
  if (typeof data === "object" && data !== null && "text" in data && typeof data.text === "string") return data.text;
  return "Done.";
}

/** Cmd-K / Ctrl-K. Lists the registry's commands. A tier 2-3 command only ever shows its card here: nothing runs from a key. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [commands, setCommands] = useState<CommandInfo[]>([]);
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState(0);
  const [form, setForm] = useState<CommandInfo>();
  const [values, setValues] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<Shown>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setPick(0);
    setForm(undefined);
    setShown(undefined);
    setError(undefined);
    fetch(url("/api/commands"))
      .then((r) => r.json())
      .then((b: unknown) => {
        const p = CommandListSchema.safeParse(b);
        if (p.success) setCommands(p.data.commands);
        else setError("The command list did not load");
      })
      .catch(() => setError("The command list did not load"));
  }, [open]);

  const entries = useMemo(() => entriesFor(commands, query), [commands, query]);

  const run = async (c: CommandInfo, args: Record<string, unknown>) => {
    setError(undefined);
    try {
      const res = await fetch(url("/api/commands"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: c.id, args, channel: "palette" }),
      });
      const body: unknown = await res.json();
      const r = CommandResultSchema.safeParse(body);
      if (!r.success) setError(typeof body === "object" && body !== null && "error" in body ? String(body.error) : "That did not work");
      else if (r.data.status === "needs_tap") setShown({ card: r.data.card, cardId: r.data.cardId });
      else if (r.data.status === "ok") setShown({ text: summarize(r.data.data) });
      else setShown({ text: r.data.message });
    } catch {
      setError("The BFF did not answer");
    }
  };

  /** The tap. Sends the card id the BFF issued; the BFF re-checks the card and decides what runs. */
  const confirm = async (cardId: string) => {
    setError(undefined);
    setBusy(true);
    try {
      const res = await fetch(url("/api/commands/confirm"), {
        method: "POST",
        headers: { "content-type": "application/json", [TAP_HEADER]: "1" },
        body: JSON.stringify({ cardId, channel: "palette" }),
      });
      const body: unknown = await res.json();
      const r = ConfirmResultSchema.safeParse(body);
      if (r.success) setShown({ text: r.data.message, link: r.data.status === "handoff" ? r.data.link : undefined });
      else {
        setShown(undefined); // the card is spent either way; ask again for a fresh one
        setError(typeof body === "object" && body !== null && "error" in body ? String(body.error) : "That did not work");
      }
    } catch {
      setError("The BFF did not answer");
    } finally {
      setBusy(false);
    }
  };

  const choose = (e: Entry | undefined) => {
    if (!e) return;
    if (e.kind === "go") {
      window.location.assign(url(e.path));
      return;
    }
    if (e.command.id === "approve-send") {
      window.location.assign(url("/decide")); // a send is approved on its Decide card
      return;
    }
    if (e.command.args.some((a) => a.required)) {
      setForm(e.command);
      setValues({});
    } else void run(e.command, {});
  };

  if (!open) return null;
  const submit = () => {
    if (!form) return;
    const args: Record<string, unknown> = {};
    for (const a of form.args) {
      const v = (values[a.name] ?? "").trim();
      if (v) args[a.name] = a.kind === "number" ? Number(v) : v;
    }
    void run(form, args);
  };

  return (
    <div className="palette__scrim" data-testid="palette" data-palette-open onMouseDown={() => setOpen(false)}>
      <div className="palette" role="dialog" aria-label="Command palette" onMouseDown={(e) => e.stopPropagation()}>
        {!form && (
          <>
            <input
              ref={input}
              autoFocus
              data-testid="palette-input"
              aria-label="Search commands"
              placeholder="Type a command"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPick(0);
                setShown(undefined);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setPick((p) => Math.min(p + 1, entries.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setPick((p) => Math.max(p - 1, 0));
                }
                else if (e.key === "Enter") choose(entries[pick]);
              }}
            />
            <ul className="palette__list" role="listbox">
              {entries.map((e, i) => (
                <li key={e.key} role="option" aria-selected={i === pick} data-testid="palette-item" data-id={e.key} onMouseEnter={() => setPick(i)} onClick={() => choose(e)}>
                  <span>{e.label}</span>
                  {e.kind === "command" && e.command.tier >= 2 && <em>asks you first</em>}
                </li>
              ))}
              {entries.length === 0 && <li className="palette__none">No command matches</li>}
            </ul>
          </>
        )}
        {form && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <h2>{form.label}</h2>
            {form.args.map((a, i) => (
              <label key={a.name}>
                {a.name}
                <input
                  autoFocus={i === 0}
                  data-testid={`palette-arg-${a.name}`}
                  inputMode={a.kind === "number" ? "decimal" : undefined}
                  value={values[a.name] ?? ""}
                  onChange={(e) => setValues({ ...values, [a.name]: e.target.value })}
                />
              </label>
            ))}
            <div className="palette__row">
              <button type="submit" data-testid="palette-run">{form.tier >= 2 ? "Show the card" : "Run"}</button>
              <button type="button" onClick={() => setForm(undefined)}>Back</button>
            </div>
          </form>
        )}
        {shown && "text" in shown && (
          <p className="palette__out" data-testid="palette-result">
            {shown.text} {shown.link && <a href={url(shown.link)} data-testid="palette-link">Open FounderOS approval</a>}
          </p>
        )}
        {shown && "card" in shown && (
          <div className="palette__card" data-testid="palette-card">
            <strong>Tier {shown.card.tier}: needs your tap</strong>
            <p>{shown.card.summary}</p>
            <small>Nothing has run. Confirm runs it once; this card expires in 5 minutes.</small>
            {shown.cardId && (
              <button type="button" data-testid="palette-confirm" disabled={busy} onClick={() => void confirm(shown.cardId as string)}>
                Confirm
              </button>
            )}
          </div>
        )}
        {error && <p className="palette__err" role="alert">{error}</p>}
        <p className="palette__hint">Enter picks · Esc closes</p>
      </div>
    </div>
  );
}
