/** Ids like T-39, PR numbers like #60 and URLs mean nothing to the ear; the screen keeps them. */
const SPOKEN_MAX_SENTENCES = 2;
const SPOKEN_MAX_WORDS = 40;

/** The spoken version of a reply: no tracker ids, PR numbers or links, at most 2 sentences and 40 words. */
export function toSpeech(text: string): string {
  const cleaned = text
    .replace(/\s*\([^()]*\bT-\d+\b[^()]*\)/g, "")
    .replace(/\s*\((?:PR\s*)?#\d+\)/gi, "")
    .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, "")
    .replace(/\bT-\d+\b/g, "")
    .replace(/\bPR\s*#\d+|#\d+\b/gi, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
  const sentences = (cleaned.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? []).slice(0, SPOKEN_MAX_SENTENCES).join("").trim();
  const words = sentences.split(/\s+/).filter(Boolean);
  if (words.length <= SPOKEN_MAX_WORDS) return sentences;
  return words.slice(0, SPOKEN_MAX_WORDS).join(" ").replace(/[,;:]$/, "") + ".";
}
