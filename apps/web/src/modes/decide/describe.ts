import type { Decision, DecisionReason } from "@founderos/contract";

const REASON_WORDS: Record<DecisionReason, string> = {
  money: "This spends money.",
  secret: "This involves a secret or key.",
  send: "This sends something to other people.",
  personal: "This is about you or your family.",
  data: "This changes data for good.",
  access: "This grants access.",
  other: "",
};

/** The plain-words reason, or "" for an ordinary decision. */
export function reasonText(reason: DecisionReason): string {
  return REASON_WORDS[reason];
}

/** A gated row (and every to-do) has no swipe or voice shortcut: the buttons are the only way to answer it. */
export function isGated(d: Pick<Decision, "reason"> & { kind?: Decision["kind"] }): boolean {
  return d.reason !== "other" || d.kind === "todo";
}

/** Waiting rows only, oldest first. */
export function queueOf(all: Decision[]): Decision[] {
  return all.filter((d) => d.status === "waiting").sort((a, b) => Date.parse(a.askedAt) - Date.parse(b.askedAt));
}

export function waitedText(askedAt: string, now: number): string {
  const min = Math.max(0, Math.floor((now - Date.parse(askedAt)) / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.floor(h / 24)} days`;
}

/** The detail line: project, task, default, why it matters, how long it has waited. */
export function detailLines(d: Decision, now: number): string[] {
  const why = reasonText(d.reason);
  const stuck = d.kind === "stuck-pr" || d.kind === "login" || d.kind === "fix-questions";
  return [
    `${d.projectId} · ${d.taskId} · ${stuck ? "open for" : "waiting"} ${waitedText(d.askedAt, now)}`,
    d.default ? `Default: ${d.default}` : "No default set.",
    stuck ? (d.url ? `Link: ${d.url}` : "Taking the default means you will do it; it comes back in a day if still true.") :
    [why, d.reversible ? "" : "It can't be undone later."].filter(Boolean).join(" ") || d.title,
  ];
}

/** The card's link, only when it is http or https; any other scheme is shown as plain text. */
export function linkHref(d: Pick<Decision, "url">): string | undefined {
  if (!d.url) return undefined;
  try {
    const p = new URL(d.url).protocol;
    return p === "http:" || p === "https:" ? d.url : undefined;
  } catch {
    return undefined;
  }
}

export type SwipeChoice = "default" | "later" | undefined;

/** Right takes the default, left is Later. Gated rows and short or mostly vertical moves do nothing. */
export function swipeChoice(d: Pick<Decision, "reason">, dx: number, dy: number): SwipeChoice {
  if (isGated(d) || Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 1.5) return undefined;
  return dx > 0 ? "default" : "later";
}
