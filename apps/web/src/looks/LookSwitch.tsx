import { LOOKS, LOOK_IDS } from "../theme/index.js";
import type { LookId } from "../theme/index.js";

export function LookSwitch({ look, onChange }: { look: LookId; onChange: (id: LookId) => void }) {
  return (
    <nav className="look-switch" aria-label="Look">
      {LOOK_IDS.map((id) => (
        <button
          key={id}
          type="button"
          data-testid={`look-${id}`}
          aria-pressed={look === id}
          aria-label={LOOKS[id].name}
          onClick={() => onChange(id)}
        >
          <span className="look-switch__key">{id.toUpperCase()}</span>
          <span className="look-switch__name">{LOOKS[id].name}</span>
        </button>
      ))}
    </nav>
  );
}
