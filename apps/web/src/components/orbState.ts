export type OrbState = "idle" | "listening" | "thinking" | "speaking";

/** The label under the orb. Until T-11 adds the mic, idle taps open Ask. */
export function orbLabel(state: OrbState): string {
  switch (state) {
    case "idle":
      return "Tap the orb to ask";
    case "listening":
      return "Listening";
    case "thinking":
      return "Thinking";
    case "speaking":
      return "Speaking · tap to stop";
  }
}

/** The label under the orb where it listens (Decide, Ask). */
export function voiceLabel(state: OrbState): string {
  return state === "idle" ? "Tap the orb and speak" : state === "listening" ? "Listening · tap when done" : orbLabel(state);
}

export function orbAriaLabel(state: OrbState): string {
  return state === "idle" ? "Talk to FounderOS" : "Stop";
}

/** The chip text: "2 need you", or "All clear" at zero. */
export function chipText(waiting: number): string {
  return waiting === 0 ? "All clear" : `${waiting} need you`;
}

/** The spoken headline: "2 need you." or "All clear." */
export function headline(waiting: number): string {
  return `${chipText(waiting)}.`;
}
