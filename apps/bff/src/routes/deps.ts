import type { AskFn } from "../ask/types.js";
import type { Adapter } from "../adapters/types.js";
import type { CardStore } from "../commands/cards.js";
import type { DecisionService } from "../decisions.js";
import type { MetricsStore } from "../metrics.js";
import type { SeenStore } from "../seen.js";
import type { TripStore } from "../trips.js";

export type Deps = { adapter: Adapter; decisions: DecisionService; metrics: MetricsStore; seen: SeenStore; trips: TripStore; cards: CardStore; ask: AskFn };
