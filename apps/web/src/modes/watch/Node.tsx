import type { CSSProperties } from "react";
import { MAX_SATS, ringSlot, type ProjectFacts } from "./model.js";

const MERIDIANS = [0, 1, 2, 3];
type Vars = CSSProperties & Record<`--${string}`, string | number>;

/** One project: a small wireframe sphere in the orb's style, with satellites, a merge pulse and a waiting count. */
export function Node({ facts, i, n, onOpen }: { facts: ProjectFacts; i: number; n: number; onOpen: () => void }) {
  const { project, running, waiting, pulses } = facts;
  const slot = ringSlot(i, n);
  const sats = Math.min(running.length, MAX_SATS);
  const style: Vars = { "--x": `${slot.x}%`, "--y": `${slot.y}%`, "--depth": slot.depth.toFixed(2) };
  const label = `${project.name}: ${running.length} running, ${waiting.length} waiting`;
  return (
    <button
      type="button"
      className="wnode"
      style={style}
      onClick={onOpen}
      aria-label={label}
      data-testid={`node-${project.id}`}
      data-running={running.length}
      data-waiting={waiting.length}
      data-pulses={pulses}
    >
      {waiting.length > 0 && <span className="wnode__glow" aria-hidden="true" />}
      {pulses > 0 && <span key={pulses} className="wnode__pulse" aria-hidden="true" />}
      <span className="wnode__sphere" aria-hidden="true">
        {MERIDIANS.map((m) => (
          <i key={m} className="wnode__mer" style={{ "--i": m } as Vars} />
        ))}
        <i className="wnode__par" />
      </span>
      {Array.from({ length: sats }, (_, s) => (
        <span key={s} className="wnode__orbit" style={{ "--s": s } as Vars} aria-hidden="true">
          <i className="wnode__sat" data-testid={`sat-${project.id}`} />
        </span>
      ))}
      {waiting.length > 0 && (
        <b className="wnode__count" data-testid={`count-${project.id}`}>
          {waiting.length}
        </b>
      )}
      <span className="wnode__label" aria-hidden="true">
        {project.name}
      </span>
    </button>
  );
}
