import { useCallback, useEffect, useState } from "react";
import { StartupListSchema, type StartupList } from "@founderos/contract";
import { url } from "../../base.js";

const REFRESH_MS = 5 * 60_000;

/** The startup list. After the first load a failed refresh keeps what is on screen. */
export function useStartups(): { list: StartupList | null; error: string | null; reload: () => void } {
  const [list, setList] = useState<StartupList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await fetch(url("/api/startups"));
      if (!res.ok) throw new Error(`startups failed (${res.status})`);
      setList(StartupListSchema.parse(await res.json()));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);
  return { list, error, reload: () => void load() };
}

const readId = (): string | null => new URLSearchParams(window.location.search).get("id");

/** The open startup lives in the address (?id=), so a link opens it and the phone's Back button closes it. */
export function useOpenId(): { id: string | null; open: (id: string) => void; close: () => void } {
  const [id, setId] = useState(readId);
  useEffect(() => {
    const onPop = () => setId(readId());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const open = useCallback((next: string) => {
    window.history.pushState({ fromList: true }, "", `${window.location.pathname}?id=${encodeURIComponent(next)}`);
    setId(next);
  }, []);
  const close = useCallback(() => {
    // Opened from the list: go back to it. Opened by a link: there is no list behind it, so replace the address.
    if ((window.history.state as { fromList?: boolean } | null)?.fromList) return window.history.back();
    window.history.replaceState(null, "", window.location.pathname);
    setId(null);
  }, []);
  return { id, open, close };
}
