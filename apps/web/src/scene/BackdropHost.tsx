import { Suspense, lazy, useEffect, useState } from "react";
import type { LookTokens } from "../theme/index.js";

// three lives only in this lazy chunk, so text paints before it downloads.
const Backdrop = lazy(() => import("./Backdrop.js"));

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    // allow-failopen: a throwing probe means no usable WebGL, so the 2D fallback renders
    return false;
  }
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

export function StaticBackdrop({ testId }: { testId?: string }) {
  return (
    <div className="backdrop backdrop--static" data-testid={testId} aria-hidden="true">
      <i className="blob blob--1" />
      <i className="blob blob--2" />
      <i className="blob blob--3" />
      <i className="horizon" />
    </div>
  );
}

export function BackdropHost({ tokens }: { tokens: LookTokens }) {
  const reduced = useReducedMotion();
  const [webgl] = useState(hasWebGL);

  if (reduced || !webgl) return <StaticBackdrop testId="backdrop-fallback" />;
  return (
    <Suspense fallback={<StaticBackdrop />}>
      <Backdrop tokens={tokens} />
    </Suspense>
  );
}
