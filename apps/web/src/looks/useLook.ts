import { useCallback, useLayoutEffect, useState } from "react";
import { LOOKS, toCssVars } from "../theme/index.js";
import type { LookId, LookTokens } from "../theme/index.js";
import { LOOK_STORAGE_KEY, resolveLook } from "./resolve.js";

function readStored(): string | null {
  try {
    return window.localStorage.getItem(LOOK_STORAGE_KEY);
  } catch {
    // allow-failopen: storage can be blocked (private mode); the look then just is not remembered
    return null;
  }
}

function writeStored(id: LookId): void {
  try {
    window.localStorage.setItem(LOOK_STORAGE_KEY, id);
  } catch {
    // allow-failopen: storage can be blocked (private mode); the look still switches for this visit
  }
}

export function initialLook(): LookId {
  const id = resolveLook(window.location.search, readStored());
  writeStored(id);
  return id;
}

export function applyTokens(tokens: LookTokens): void {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(toCssVars(tokens))) root.style.setProperty(name, value);
  root.dataset.look = tokens.id;
}

export function useLook(): { look: LookId; tokens: LookTokens; setLook: (id: LookId) => void } {
  const [look, setLookState] = useState<LookId>(initialLook);
  const tokens = LOOKS[look];

  useLayoutEffect(() => {
    applyTokens(tokens);
  }, [tokens]);

  const setLook = useCallback((id: LookId) => {
    setLookState(id);
    writeStored(id);
    const url = new URL(window.location.href);
    url.searchParams.set("look", id);
    window.history.replaceState(null, "", url);
  }, []);

  return { look, tokens, setLook };
}
