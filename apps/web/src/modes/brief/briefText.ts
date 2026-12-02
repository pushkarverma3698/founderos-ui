import type { Brief, Proof } from "@founderos/contract";
import type { OrbState } from "../../components/orbState.js";

/** "Nothing moved since 9:30 am", with the day when it is not today. */
export function emptyText(sinceIso: string, now: Date = new Date()): string {
  const since = new Date(sinceIso);
  const time = since.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
  const sameDay = since.toDateString() === now.toDateString();
  const day = sameDay ? "" : ` on ${since.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
  return `Nothing moved since ${time}${day}`;
}

/** What the orb says for the whole brief. Mirrors the BFF's text: headline, then the detail. */
export function spokenBrief(brief: Brief): string {
  if (brief.projects.length === 0) return emptyText(brief.since);
  return brief.projects.map((p) => (p.detail ? `${p.headline ?? p.name}. ${p.detail}.` : `${p.headline ?? p.name}.`)).join(" ");
}

export function briefOrbLabel(state: OrbState, canSpeak: boolean): string {
  if (!canSpeak) return "Read aloud isn't available here";
  return state === "speaking" ? "Speaking · tap to stop" : "Tap the orb to read aloud";
}

/** The badge on a merged line: "Verified", "2 not verified: first item", or "No proof". */
export function proofBadge(proof: Proof): string {
  if (proof.status === "verified") return "Verified";
  if (proof.status === "none") return "No proof";
  return `${proof.notVerified.length} not verified: ${proof.notVerified[0] ?? ""}`;
}
