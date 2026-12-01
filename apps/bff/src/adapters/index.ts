import { createMockAdapter } from "./mock.js";
import type { Adapter } from "./types.js";

/** ADAPTER=mock (default). The live tracker adapter lands later. */
export function createAdapter(name: string | undefined = "mock"): Adapter {
  if (name === "mock") return createMockAdapter();
  throw new Error(`unknown ADAPTER "${name}" (only "mock" exists yet)`);
}
