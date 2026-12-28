import type { CommandInfo } from "@founderos/contract";

export type Entry =
  | { kind: "go"; key: string; label: string; path: string }
  | { kind: "command"; key: string; label: string; command: CommandInfo };

export const GO: Entry[] = [
  { kind: "go", key: "go-home", label: "Go to Home", path: "/" },
  { kind: "go", key: "go-decide", label: "Go to Decide", path: "/decide" },
  { kind: "go", key: "go-brief", label: "Go to Brief", path: "/brief" },
  { kind: "go", key: "go-watch", label: "Go to Watch", path: "/watch" },
  { kind: "go", key: "go-startups", label: "Go to Startups", path: "/startups" },
  { kind: "go", key: "go-ask", label: "Go to Ask", path: "/ask" },
];

/** Letters of the query must appear in order. Lower score is better; undefined is no match. */
export function fuzzy(query: string, text: string): number | undefined {
  const q = query.toLowerCase().replace(/\s+/g, "");
  const t = text.toLowerCase();
  let at = -1;
  let score = 0;
  for (const ch of q) {
    const next = t.indexOf(ch, at + 1);
    if (next < 0) return undefined;
    score += next - at - 1;
    at = next;
  }
  return score + (t.startsWith(q) ? -100 : 0);
}

export function entriesFor(commands: CommandInfo[], query: string): Entry[] {
  const all: Entry[] = [...commands.map((c): Entry => ({ kind: "command", key: c.id, label: c.label, command: c })), ...GO];
  if (!query.trim()) return all;
  return all
    .map((e) => ({ e, s: fuzzy(query, e.label + " " + (e.kind === "command" ? e.command.id : "")) }))
    .filter((x): x is { e: Entry; s: number } => x.s !== undefined)
    .sort((a, b) => a.s - b.s)
    .map((x) => x.e);
}

/** True when a key press is for a text field or the palette, so single-letter shortcuts stay quiet. */
export function keysBlocked(e: { target: EventTarget | null }, doc: Pick<Document, "querySelector"> = document): boolean {
  const el = e.target;
  if (el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return true;
  return doc.querySelector("[data-palette-open]") !== null;
}
