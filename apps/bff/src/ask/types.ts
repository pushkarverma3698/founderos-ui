import type { AskRequest, ModelReply } from "@founderos/contract";

/** Answers one line of talk. The real one runs `claude -p`; the mock returns a canned reply. */
export type AskFn = (req: AskRequest) => Promise<ModelReply>;
