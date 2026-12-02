import { useEffect, useState } from "react";
import { enablePush, pushState, type PushState } from "./pushClient.js";

/** The one alerts switch. Hidden when the BFF has no VAPID keys or the browser cannot push. */
export function PushToggle() {
  const [state, setState] = useState<PushState>("hidden");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    pushState().then(setState, () => setState("hidden"));
  }, []);
  if (state === "hidden") return null;
  if (state === "install") return <p className="home__detail" data-testid="push-install">Add FounderOS to your Home Screen to get alerts.</p>;
  if (state === "blocked") return <p className="home__detail" data-testid="push-blocked">Alerts are blocked in this browser's settings.</p>;
  if (state === "on") return <p className="home__detail" data-testid="push-on">Alerts on.</p>;
  return (
    <button
      type="button"
      className="push-toggle"
      data-testid="push-enable"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        enablePush().then(setState, () => setState("ask")).finally(() => setBusy(false));
      }}
    >
      Turn on alerts
    </button>
  );
}
