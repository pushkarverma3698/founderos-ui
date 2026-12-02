import { Node } from "./Node.js";
import type { ProjectFacts } from "./model.js";

/** The ring. Plain CSS 3D, no WebGL; only transform and opacity animate. */
export function Scene({ facts, onOpen }: { facts: ProjectFacts[]; onOpen: (id: string) => void }) {
  return (
    <div className="wscene" data-testid="scene" data-dense={facts.length > 10}>
      <i className="wscene__ring" aria-hidden="true" />
      {facts.map((f, i) => (
        <Node key={f.project.id} facts={f} i={i} n={facts.length} onOpen={() => onOpen(f.project.id)} />
      ))}
    </div>
  );
}
