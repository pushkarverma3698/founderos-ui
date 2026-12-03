/** Speech out through the browser's own engine: $0, no key. Utterances queue on speechSynthesis in order. */
import { nativeSpeak, nativeVoice } from "./bridge.js";

export function canSpeak(): boolean {
  if (nativeVoice()) return true;
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

/** Queue `text` after whatever is already being said. Resolves when it ends, errors or is stopped. Never rejects. */
export function speak(text: string, onBoundary?: (charIndex: number) => void): Promise<void> {
  if (!canSpeak() || !text.trim()) return Promise.resolve();
  const native = nativeVoice();
  if (native) return nativeSpeak(native, text);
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
  const native = nativeVoice();
  if (native) return native.stopSpeaking();
  if (canSpeak()) window.speechSynthesis.cancel();
}
