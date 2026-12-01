import { createLiveAdapter } from "./live/index.js";
import { createMockAdapter } from "./mock.js";
import type { Adapter } from "./types.js";

/** ADAPTER=mock (default) or ADAPTER=live (real tracker, gh and systemd). */
export function createAdapter(name: string | undefined = "mock"): Adapter {
  if (name === "mock") return createMockAdapter();
  if (name === "live") return createLiveAdapter();
  throw new Error(`unknown ADAPTER "${name}" (mock or live)`);
}
