import type { Adapter } from "../adapters/types.js";
import type { DecisionService } from "../decisions.js";

export type Deps = { adapter: Adapter; decisions: DecisionService };
