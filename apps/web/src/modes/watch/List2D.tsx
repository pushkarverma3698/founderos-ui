import type { ProjectFacts } from "./model.js";

/** The same facts as the ring, as a list: reduced motion, Drive mode and anyone who prefers it. */
export function List2D({ facts, onOpen }: { facts: ProjectFacts[]; onOpen: (id: string) => void }) {
  return (
    <ul className="wlist" data-testid="list2d">
      {facts.map(({ project, running, waiting, pulses }) => (
        <li key={project.id}>
          <button type="button" className="wrow" onClick={() => onOpen(project.id)} data-testid={`row-${project.id}`} data-running={running.length} data-waiting={waiting.length} data-pulses={pulses}>
            <span className="wrow__name">{project.name}</span>
            <span className="wrow__facts">
              <span className="wtag wtag--listen" data-on={running.length > 0}>
                {running.length > 0 ? `${running.length} running` : "idle"}
              </span>
              <span className="wtag wtag--warm" data-on={waiting.length > 0}>
                {waiting.length > 0 ? `${waiting.length} waiting` : "none waiting"}
              </span>
              {pulses > 0 && <span className="wtag wtag--accent" data-on="true">{pulses} merged</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
