import type { AskRequest, ModelReply } from "@founderos/contract";

/** What the orb asks: his line, the thread, the act waiting for his yes (its read-back summary), and a note when GitHub's limit holds. */
export type AskInput = Pick<AskRequest, "text" | "history"> & { waitingOn?: string; githubNote?: string };

/** Answers one line of talk. The real one runs `claude -p`; the mock returns a canned reply. */
export type AskFn = (req: AskInput) => Promise<ModelReply>;
