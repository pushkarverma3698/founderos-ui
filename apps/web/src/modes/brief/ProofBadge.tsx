import { useState } from "react";
import type { Proof } from "@founderos/contract";
import { proofBadge } from "./briefText.js";

/** One badge per merged line; a tap opens the bullets and the checks link. Plain DOM, so it is the 2D view too. */
export function ProofBadge({ proof }: { proof: Proof }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="proof" data-status={proof.status}>
      <button type="button" className="proof__badge" data-testid="proof-badge" aria-expanded={open} onClick={() => setOpen(!open)}>
        {proofBadge(proof)}
      </button>
      {open && (
        <span className="proof__panel" data-testid="proof-panel">
          <strong>How it was verified</strong>
          <ul>{proof.verified.length ? proof.verified.map((v) => <li key={v}>{v}</li>) : <li>Nothing listed</li>}</ul>
          <strong>Not verified</strong>
          <ul>{proof.notVerified.length ? proof.notVerified.map((v) => <li key={v}>{v}</li>) : <li>None</li>}</ul>
          <a href={proof.checksUrl} target="_blank" rel="noreferrer" data-testid="proof-checks">Checks</a>
        </span>
      )}
    </span>
  );
}
