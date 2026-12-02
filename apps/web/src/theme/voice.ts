import "@fontsource/space-grotesk/latin-500.css";
import "@fontsource/space-grotesk/latin-600.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";

// The one theme: Aurora tokens and type from docs/design.md. Dark only.
export const voice = {
  color: {
    bg: "#07061A",
    bg2: "#16123A",
    text: "#F1EFFF",
    muted: "#B3B1D6",
    accent: "#9D8CFF",
    accentSoft: "rgba(157, 140, 255, 0.18)",
    listen: "#41E4FF",
    warm: "#FFB86B",
    warmSoft: "rgba(255, 184, 107, 0.14)",
    onAccent: "#0B0820",
    line: "rgba(157, 140, 255, 0.32)",
    surface: "rgba(22, 18, 58, 0.6)",
    down: "#FF8AA1",
  },
  type: {
    display: "'Space Grotesk', system-ui, sans-serif",
    body: "'Inter', system-ui, sans-serif",
  },
  radius: { card: "24px", pill: "999px" },
  motion: { duration: "360ms", ease: "cubic-bezier(0.22, 1, 0.36, 1)" },
} as const;

/** CSS custom properties for :root. The --c-*, --f-*, --r-* and --m-* names are the ones ask.css and styles.css read. */
export function voiceCssVars(): Record<string, string> {
  const { color, type, radius, motion } = voice;
  return {
    "--c-bg": color.bg,
    "--c-bg2": color.bg2,
    "--c-text": color.text,
    "--c-text-muted": color.muted,
    "--c-accent": color.accent,
    "--c-accent-soft": color.accentSoft,
    "--c-listen": color.listen,
    "--c-warm": color.warm,
    "--c-warm-soft": color.warmSoft,
    "--c-on-accent": color.onAccent,
    "--c-surface": color.surface,
    "--c-surface-border": color.line,
    "--c-down": color.down,
    "--f-display": type.display,
    "--f-body": type.body,
    "--r-card": radius.card,
    "--r-pill": radius.pill,
    "--m-duration": motion.duration,
    "--m-ease": motion.ease,
  };
}

export function applyVoiceTheme(root: HTMLElement): void {
  for (const [name, value] of Object.entries(voiceCssVars())) root.style.setProperty(name, value);
}
