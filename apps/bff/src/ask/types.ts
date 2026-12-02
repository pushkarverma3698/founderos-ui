import type { AskRequest, ModelReply } from "@founderos/contract";

/** What the orb asks: his line, the thread, and the act waiting for his yes (its read-back summary), if any. */
export type AskInput = Pick<AskRequest, "text" | "history"> & { waitingOn?: string };

/** Answers one line of talk. The real one runs `claude -p`; the mock returns a canned reply. */
export type AskFn = (req: AskInput) => Promise<ModelReply>;
