import "@fontsource/fraunces/latin-400.css";
import "@fontsource/fraunces/latin-500.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import type { LookTokens } from "./types.js";

// Look C: aurora. Soft moving gradients, depth blur, one warm accent.
export const lookC: LookTokens = {
  id: "c",
  name: "Aurora",
  eyebrow: "Good evening",
  color: {
    bg: "#140d1c",
    bgGlow: "rgba(255, 150, 90, 0.25)",
    surface: "rgba(48, 24, 58, 0.42)",
    surfaceBorder: "rgba(255, 226, 205, 0.28)",
    text: "#fff4ec",
    textMuted: "#ecd3c8",
    accent: "#ffa56b",
    accentSoft: "rgba(255, 165, 107, 0.2)",
    ok: "#ffc27a",
    down: "#ff7b8a",
  },
  type: {
    display: "'Fraunces', Georgia, serif",
    body: "'Inter', system-ui, sans-serif",
    mono: "'Inter', system-ui, sans-serif",
    titleSize: "2.9rem",
    titleWeight: "400",
    titleTracking: "-0.02em",
    titleTransform: "none",
  },
  glow: {
    card: "0 40px 90px -30px rgba(255, 140, 90, 0.35), inset 0 1px 0 rgba(255, 240, 230, 0.32)",
    accent: "0 0 22px rgba(255, 165, 107, 0.9)",
  },
  radius: { card: "36px", pill: "999px" },
  card: { blur: "34px", bracket: "0px", scanlines: "0", horizon: "0" },
  motion: { duration: "700ms", ease: "cubic-bezier(0.33, 1, 0.68, 1)", drift: "22s" },
  scene: { kind: "aurora", colors: ["#ff9a62", "#b455d8", "#4f7cff"], density: 1, speed: 0.12 },
};
