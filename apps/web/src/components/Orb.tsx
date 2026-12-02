import { orbAriaLabel, type OrbState } from "./orbState.js";
import "./orb.css";

const MERIDIANS = Array.from({ length: 8 }, (_, i) => i);
const BARS = Array.from({ length: 60 }, (_, i) => i);
// Latitudes of the 5 parallels: radius factor (cos) and height factor (sin).
const PARALLELS = [-60, -30, 0, 30, 60].map((deg) => ({
  k: Math.cos((deg * Math.PI) / 180).toFixed(3),
  h: Math.sin((deg * Math.PI) / 180).toFixed(3),
}));

type Vars = Record<`--${string}`, string | number>;

/** The CSS 3D orb: the one talk control. `state` is exposed as data-state for the voice engine (T-11). */
export function Orb({ state, onClick }: { state: OrbState; onClick: () => void }) {
  return (
    <button type="button" className="orb" data-testid="orb" data-state={state} aria-label={orbAriaLabel(state)} onClick={onClick}>
      <span className="orb__glow" aria-hidden="true" />
      <span className="orb__pulse" aria-hidden="true" />
      <span className="orb__bars" aria-hidden="true">
        {BARS.map((i) => (
          <i key={i} style={{ "--i": i, "--b": 0.25 + ((i * 13) % 5) * 0.15, "--d": `${420 + ((i * 37) % 7) * 60}ms` } as Vars} />
        ))}
      </span>
      <span className="orb__sphere" aria-hidden="true">
        {MERIDIANS.map((i) => (
          <i key={i} className="orb__mer" data-solid={i === 0} style={{ "--i": i } as Vars} />
        ))}
        {PARALLELS.map((p) => (
          <i key={p.h} className="orb__par" style={{ "--k": p.k, "--h": p.h } as Vars} />
        ))}
      </span>
      <span className="orb__core" aria-hidden="true" />
      <span className="orb__orbit" aria-hidden="true">
        <i className="orb__ring" />
        <i className="orb__sat-wrap">
          <i className="orb__sat" />
        </i>
      </span>
    </button>
  );
}
