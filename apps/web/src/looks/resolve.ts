import type { LookId } from "../theme/types.js";

export const LOOK_STORAGE_KEY = "founderos.look";

export function parseLook(value: string | null | undefined): LookId | null {
  return value === "a" || value === "b" || value === "c" ? value : null;
}

// The ?look= param wins, then the remembered choice, then A.
export function resolveLook(search: string, stored: string | null): LookId {
  const fromUrl = parseLook(new URLSearchParams(search).get("look"));
  return fromUrl ?? parseLook(stored) ?? "a";
}
