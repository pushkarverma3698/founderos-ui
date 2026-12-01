import "@fontsource/chakra-petch/latin-500.css";
import "@fontsource/chakra-petch/latin-600.css";
import "@fontsource/share-tech-mono/latin-400.css";
import type { LookTokens } from "./types.js";

// Look B: holo grid. Wireframe floor, cyan lines, HUD type.
export const lookB: LookTokens = {
  id: "b",
  name: "Holo grid",
  eyebrow: "SYS // FOUNDEROS",
  color: {
    bg: "#010a10",
    bgGlow: "rgba(0, 229, 255, 0.2)",
    surface: "rgba(0, 24, 34, 0.62)",
    surfaceBorder: "rgba(0, 229, 255, 0.55)",
    text: "#d9fbff",
    textMuted: "#5fb8c7",
    accent: "#00e5ff",
    accentSoft: "rgba(0, 229, 255, 0.12)",
    ok: "#00ffa8",
    down: "#ff4d6d",
  },
  type: {
    display: "'Chakra Petch', system-ui, sans-serif",
    body: "'Share Tech Mono', ui-monospace, monospace",
    mono: "'Share Tech Mono', ui-monospace, monospace",
    titleSize: "2.3rem",
    titleWeight: "600",
    titleTracking: "0.16em",
    titleTransform: "uppercase",
  },
  glow: {
    card: "0 0 0 1px rgba(0, 229, 255, 0.12), 0 0 38px rgba(0, 229, 255, 0.22), inset 0 0 40px rgba(0, 229, 255, 0.07)",
    accent: "0 0 12px rgba(0, 229, 255, 0.95)",
  },
  radius: { card: "4px", pill: "2px" },
  card: { blur: "6px", bracket: "18px", scanlines: "1", horizon: "1" },
  motion: { duration: "220ms", ease: "steps(6, end)", drift: "8s" },
  scene: { kind: "holo", colors: ["#00e5ff", "#0a5f73"], density: 28, speed: 0.6 },
};
