import { useState } from "react";
import { ConfirmResultSchema, TAP_HEADER, type TapCard } from "@founderos/contract";
import { url } from "../base.js";

/** The tier 2-3 card an answer proposed. Nothing runs until the founder taps; the BFF re-checks the card and decides what happens. */
export function ConfirmCard({ card, cardId }: { card: TapCard; cardId: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string>();

  const tap = async () => {
    setBusy(true);
    try {
      const res = await fetch(url("/api/commands/confirm"), {
        method: "POST",
        headers: { "content-type": "application/json", [TAP_HEADER]: "1" },
        body: JSON.stringify({ cardId, channel: "button" }),
      });
      const body: unknown = await res.json();
      const r = ConfirmResultSchema.safeParse(body);
      setDone(r.success ? r.data.message : typeof body === "object" && body !== null && "error" in body ? String(body.error) : "That did not work");
    } catch {
      setDone("The server did not answer");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="home__confirm" data-testid="confirm-card">
      <p className="home__confirm-text">{card.summary}</p>
      {done ? (
        <p className="home__confirm-text" data-testid="confirm-done">{done}</p>
      ) : (
        <button type="button" className="ask__btn" data-testid="confirm-tap" disabled={busy} onClick={() => void tap()}>Confirm</button>
      )}
    </div>
  );
}
