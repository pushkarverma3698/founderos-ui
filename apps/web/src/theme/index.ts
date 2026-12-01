import { lookA } from "./a.js";
import { lookB } from "./b.js";
import { lookC } from "./c.js";
import type { LookId, LookTokens } from "./types.js";

export type { LookId, LookTokens } from "./types.js";
export { toCssVars } from "./types.js";

export const LOOK_IDS: readonly LookId[] = ["a", "b", "c"];

export const LOOKS: Record<LookId, LookTokens> = { a: lookA, b: lookB, c: lookC };
