import { useEffect, useState } from "react";

type Sentinel = { release(): Promise<void> };

/** Hold a screen Wake Lock while `on`; take it again when the tab comes back. `held` is false where the API is missing or refuses. */
export function useWakeLock(on: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!on) return;
    let sentinel: Sentinel | undefined;
    let gone = false;
    const take = async (): Promise<void> => {
      const wl = (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<Sentinel> } }).wakeLock;
      if (!wl) return setHeld(false);
      try {
        const s = await wl.request("screen");
        if (gone) return void s.release();
        sentinel = s;
        setHeld(true);
      } catch {
        // allow-failopen: no lock only means the screen may sleep; the page says so
        setHeld(false);
      }
    };
    const onVisible = (): void => {
      if (document.visibilityState === "visible") void take();
    };
    void take();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release();
      setHeld(false);
    };
  }, [on]);
  return held;
}
