import type { Brief, Decision, Event, IdeaCreated, IdeaDraft, IdeaPreview, Project, Run, RoutineStart, StartupList, ApprovalList, ApprovalDecision, ApprovalResult } from "@founderos/contract";

/** What the adapter is asked to write once the BFF's undo window has closed. "later" never reaches it. */
export type DecisionAction = { kind: "default" } | { kind: "answer"; text: string } | { kind: "done" } | { kind: "cant"; text?: string };

/** An open PR that waits on the founder. `id` matches the stuck-PR decision id for the same PR, so the two never show twice. */
export type WaitingPr = { id: string; project: string; number: number; title: string; url: string; openedAt: string };

/** GitHub's rate limit as the BFF last saw it: when it hit, when it lifts, how old the data served since is (ISO, null when unknown). */
export type GithubLimit = { since: string; resetAt: string | null; dataFrom: string | null };

/** The one seam between the BFF and a task source. Mock today, the real tracker later. */
export interface Adapter {
  getBrief(since: Date): Promise<Brief>;
  listDecisions(): Promise<Decision[]>;
  listProjects(): Promise<Project[]>;
  getProject(id: string): Promise<Project | undefined>;
  listRuns(): Promise<Run[]>;
  applyDecision(id: string, action: DecisionAction): Promise<void>;
  previewIdea(text: string): Promise<IdeaPreview>;
  /** Files the (possibly edited) draft as a task card. */
  createIdea(draft: IdeaDraft): Promise<IdeaCreated>;
  /** Starts the project's routine, or says it is already running. */
  startRoutine(projectId: string): Promise<RoutineStart>;
  /** Optional: a feature an adapter may lack; the command handler answers 501 when it is missing. */
  parkTask?(projectId: string, taskId: string): Promise<void>;
  /** Asks CI to run again on the project's base branch. */
  rerunCi?(projectId: string): Promise<{ projectId: string; state: "started" }>;
  /** The head commit of a PR, so a tier-3 card can pin what the founder saw. */
  prHead?(projectId: string, pr: number): Promise<string>;
  /** The head and the base branch of a PR in one read, so the policy can tell a merge to beta from one to main. */
  prInfo?(projectId: string, pr: number): Promise<{ headSha: string; base: string }>;
  /** Lands the PR only if its head is still `headSha` (GitHub's match-head-commit guard). Missing: confirm answers 501. */
  mergePr?(projectId: string, pr: number, headSha: string): Promise<{ merged: true; sha: string }>;
  /** Records a spend. Only the mock has one; the live adapter never moves money, so confirm hands off to FounderOS. */
  recordSpend?(what: string, amount: number): Promise<{ recorded: true }>;
  /** Optional: open PRs waiting on his review or merge, one `gh` call per repo. Missing means none. */
  listWaitingPrs?(): Promise<WaitingPr[]>;
  /** Optional: GitHub's rate limit if it holds now, else null. Missing means GitHub is never limited (mock). */
  githubLimit?(): Promise<GithubLimit | null>;
  /** Optional: every funded startup FounderOS found, newest first, with its dossier. Missing: the route answers 501. */
  listStartups?(): Promise<StartupList>;
  /** Optional: FounderOS approvals (email drafts, job applications) still waiting. Missing: the route answers 501. */
  listApprovals?(): Promise<ApprovalList>;
  /** Optional: approve or reject one. FounderOS does the send; a second call answers `already_handled`. */
  decideApproval?(id: string, decision: ApprovalDecision): Promise<ApprovalResult>;
  /** Returns the unsubscribe function. */
  subscribe(listener: (event: Event) => void): () => void;
}

/** Thrown by an adapter for a feature it does not have; routes answer 501. */
export class NotImplementedError extends Error {}

/** Thrown by an adapter when the caller sent something it will not act on (an unknown project, a bad name); routes answer 400. */
export class InvalidInputError extends Error {}
