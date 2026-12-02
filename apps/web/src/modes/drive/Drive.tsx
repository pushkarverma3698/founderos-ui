import { useRef } from "react";
import { chipText } from "../../components/orbState.js";
import { createEnder } from "./endDrive.js";
import { useDrive } from "./useDrive.js";
import { useWakeLock } from "./wakeLock.js";
import "./drive.css";

/** Drive mode: big type, no 3D, no motion, two buttons. The voice loop does the work; the screen shows what it said. */
export function Drive() {
  const d = useDrive();
  const held = useWakeLock(true);
  /** The window opens when the page does; End drive says what was decided since, once. */
  const end = useRef(createEnder(new Date().toISOString(), () => window.location.assign("/")));
  const waiting = d.queue ? chipText(d.queue.length) : "Checking in";
  return (
    <main className="drive" data-testid="drive">
      <header className="drive__top">
        <span data-testid="drive-count">Drive · {waiting}</span>
        <button type="button" data-testid="drive-end" onClick={() => { d.stop(); void end.current(); }}>End drive</button>
      </header>
      <section className="drive__talk" aria-live="polite">
        <p className="drive__line" data-testid="drive-line">{d.line || "Ready when you are."}</p>
        {d.heard && <p className="drive__heard" data-testid="heard">You said “{d.heard}”</p>}
        {d.problem && <p className="drive__heard drive__problem" role="alert">{d.problem}</p>}
      </section>
      <button type="button" className="drive__go" data-testid="drive-go" data-phase={d.phase} onClick={d.running ? d.stop : () => void d.start()}>
        {d.phase === "idle" ? "Start" : d.phase === "listening" ? "Listening · tap to stop" : "Speaking · tap to stop"}
      </button>
      <p className="drive__note" data-testid="drive-note">
        {held ? "The screen stays on." : "The screen may sleep."} A locked screen stops the microphone, so keep it on while you drive.
      </p>
    </main>
  );
}
