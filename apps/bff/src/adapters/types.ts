import type { Brief, Decision, Event, IdeaCreated, IdeaPreview, Project, Run } from "@founderos/contract";

/** What the adapter is asked to write once the BFF's undo window has closed. "later" never reaches it. */
export type DecisionAction = { kind: "default" } | { kind: "answer"; text: string };

/** The one seam between the BFF and a task source. Mock today, the real tracker later. */
export interface Adapter {
  getBrief(since: Date): Promise<Brief>;
  listDecisions(): Promise<Decision[]>;
  listProjects(): Promise<Project[]>;
  getProject(id: string): Promise<Project | undefined>;
  listRuns(): Promise<Run[]>;
  applyDecision(id: string, action: DecisionAction): Promise<void>;
  previewIdea(text: string): Promise<IdeaPreview>;
  createIdea(text: string): Promise<IdeaCreated>;
  /** Returns the unsubscribe function. */
  subscribe(listener: (event: Event) => void): () => void;
}

/** Thrown by an adapter for a feature it does not have; routes answer 501. */
export class NotImplementedError extends Error {}
