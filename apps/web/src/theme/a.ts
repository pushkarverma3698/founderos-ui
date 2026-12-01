import "@fontsource/sora/latin-500.css";
import "@fontsource/sora/latin-600.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import type { LookTokens } from "./types.js";

// Look A: glass orbit. Dark glass panels over a slow particle field, one violet accent.
export const lookA: LookTokens = {
  id: "a",
  name: "Glass orbit",
  eyebrow: "Founder OS",
  color: {
    bg: "#06070d",
    bgGlow: "rgba(124, 108, 255, 0.22)",
    surface: "rgba(22, 24, 40, 0.52)",
    surfaceBorder: "rgba(255, 255, 255, 0.14)",
    text: "#f4f5ff",
    textMuted: "#9aa0c4",
    accent: "#8b7bff",
    accentSoft: "rgba(139, 123, 255, 0.18)",
    ok: "#8b7bff",
    down: "#ff8aa1",
  },
  type: {
    display: "'Sora', system-ui, sans-serif",
    body: "'Inter', system-ui, sans-serif",
    mono: "'Inter', system-ui, sans-serif",
    titleSize: "2.6rem",
    titleWeight: "600",
    titleTracking: "-0.03em",
    titleTransform: "none",
  },
  glow: {
    card: "0 30px 80px -20px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.18)",
    accent: "0 0 18px rgba(139, 123, 255, 0.85)",
  },
  radius: { card: "28px", pill: "999px" },
  card: { blur: "22px", bracket: "0px", scanlines: "0", horizon: "0" },
  motion: { duration: "420ms", ease: "cubic-bezier(0.22, 1, 0.36, 1)", drift: "14s" },
  scene: { kind: "orbit", colors: ["#8b7bff", "#c9c2ff"], density: 1600, speed: 0.05 },
};
