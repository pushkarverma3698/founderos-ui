import { createLiveAdapter } from "./live/index.js";
import { realReadDeployed } from "./live/deployed.js";
import { createMockAdapter } from "./mock.js";
import type { Adapter } from "./types.js";

/** ADAPTER=mock (default) or ADAPTER=live (real tracker, gh and systemd). */
export function createAdapter(name: string | undefined = "mock"): Adapter {
  if (name === "mock") return createMockAdapter();
  if (name === "live") return createLiveAdapter({ readDeployed: realReadDeployed });
  throw new Error(`unknown ADAPTER "${name}" (mock or live)`);
}
