/** What he meant by a spoken phrase. A pure parser: no browser APIs, so every phrasing is unit-tested. */
export type Intent =
  | { kind: "default" }
  | { kind: "later" }
  | { kind: "undo" }
  | { kind: "repeat" }
  | { kind: "answer"; text: string }
  | { kind: "none" };

const LEAD = /^(?:(?:um+|uh+|er+m?|hmm+|ok(?:ay)?|so|well|hey|please|just)[\s,.!?]+)+/i;
const TAIL = /(?:[\s,.!?]+(?:please|thanks|thank you))+[\s.!?]*$/i;

const PHRASES: Record<Exclude<Intent["kind"], "answer" | "none">, string[]> = {
  default: [
    "take the default", "take default", "default", "use the default", "use default", "go with the default", "go with default",
    "yes do it", "yes", "yeah", "yep", "yup", "sure", "do it", "go ahead", "yes go ahead",
  ],
  later: ["later", "skip", "skip it", "skip this", "skip this one", "skip that", "next", "next one", "not now", "snooze", "ask me later", "remind me later", "pass"],
  undo: ["undo", "undo that", "undo it", "cancel that", "take it back", "go back"],
  repeat: ["read it again", "read that again", "read it to me again", "repeat", "repeat that", "repeat it", "say that again", "say it again", "say again", "again"],
};

const LOOKUP = new Map<string, Exclude<Intent["kind"], "answer" | "none">>(
  (Object.entries(PHRASES) as [keyof typeof PHRASES, string[]][]).flatMap(([kind, list]) => list.map((p) => [p, kind] as const)),
);

/** Lower-case, no punctuation, no filler words at either end. */
function clean(said: string): string {
  let s = said.trim().replace(LEAD, "").replace(TAIL, "");
  s = s.toLowerCase().replace(/[^a-z0-9'\s]/g, " ").replace(/\s+/g, " ").trim();
  return s.replace(LEAD, "").trim();
}

export function parseIntent(said: string): Intent {
  const answer = said.trim().replace(LEAD, "").match(/^(?:my answer is|answer|reply|respond)\b[\s:,-]*(.+)$/is);
  if (answer) {
    const text = (answer[1] ?? "").replace(/[\s,.!?]+$/, "").trim();
    if (text && text.toLowerCase() !== "please") return { kind: "answer", text };
    return { kind: "none" };
  }
  const kind = LOOKUP.get(clean(said));
  return kind ? { kind } : { kind: "none" };
}
