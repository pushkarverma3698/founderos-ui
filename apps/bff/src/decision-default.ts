import type { Decision } from "@founderos/contract";

/** "none: ..." and empty mean the card has no default to take. The one rule, shared by the service and the live adapter. */
export const hasDefault = (d: Pick<Decision, "default">): boolean => d.default.trim() !== "" && !/^none\b/i.test(d.default.trim());
