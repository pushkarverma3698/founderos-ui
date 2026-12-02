/** Speech out through the browser's own engine: $0, no key. Utterances queue on speechSynthesis in order. */
export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

/** Queue `text` after whatever is already being said. Resolves when it ends, errors or is stopped. Never rejects. */
export function speak(text: string, onBoundary?: (charIndex: number) => void): Promise<void> {
  if (!canSpeak() || !text.trim()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    if (onBoundary) utterance.onboundary = (e) => onBoundary(e.charIndex);
    window.speechSynthesis.speak(utterance);
  });
}

/** Drop the queue and silence the current utterance. */
export function stopSpeaking(): void {
  if (canSpeak()) window.speechSynthesis.cancel();
}
