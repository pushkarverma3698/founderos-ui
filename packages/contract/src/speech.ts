/** Ids like T-39, PR numbers like #60 and URLs mean nothing to the ear; the screen keeps them. */
const SPOKEN_MAX_SENTENCES = 2;
const SPOKEN_MAX_WORDS = 40;

/** Text with tracker ids, PR numbers and links removed, at full length (Drive reads whole briefs and cards). */
export function speakable(text: string): string {
  return text
    .replace(/\s*\([^()]*\bT-\d+\b[^()]*\)/g, "")
    .replace(/\s*\((?:PR\s*)?#\d+\)/gi, "")
    .replace(/(?:\bhttps?:\/\/|\bwww\.)\S*?(?=[.,;:!?)]*(?:\s|$))/gi, "")
    .replace(/\bT-\d+\b/g, "")
    .replace(/\bPR\s*#\d+|#\d+\b/gi, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** The spoken version of an orb reply: speakable(), then at most 2 sentences and 40 words. */
export function toSpeech(text: string): string {
  const cleaned = speakable(text);
  const sentences = (cleaned.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? []).slice(0, SPOKEN_MAX_SENTENCES).join("").trim();
  const words = sentences.split(/\s+/).filter(Boolean);
  if (words.length <= SPOKEN_MAX_WORDS) return sentences;
  return words.slice(0, SPOKEN_MAX_WORDS).join(" ").replace(/[,;:]$/, "") + ".";
}
