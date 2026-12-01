export type LookId = "a" | "b" | "c";

export type SceneKind = "orbit" | "holo" | "aurora";

export interface LookTokens {
  id: LookId;
  name: string;
  eyebrow: string;
  color: {
    bg: string;
    bgGlow: string;
    surface: string;
    surfaceBorder: string;
    text: string;
    textMuted: string;
    accent: string;
    accentSoft: string;
    ok: string;
    down: string;
  };
  type: {
    display: string;
    body: string;
    mono: string;
    titleSize: string;
    titleWeight: string;
    titleTracking: string;
    titleTransform: string;
  };
  glow: { card: string; accent: string };
  radius: { card: string; pill: string };
  card: { blur: string; bracket: string; scanlines: string; horizon: string };
  motion: { duration: string; ease: string; drift: string };
  scene: {
    kind: SceneKind;
    colors: string[];
    density: number;
    speed: number;
  };
}

export function toCssVars(t: LookTokens): Record<string, string> {
  return {
    "--c-bg": t.color.bg,
    "--c-bg-glow": t.color.bgGlow,
    "--c-surface": t.color.surface,
    "--c-surface-border": t.color.surfaceBorder,
    "--c-text": t.color.text,
    "--c-text-muted": t.color.textMuted,
    "--c-accent": t.color.accent,
    "--c-accent-soft": t.color.accentSoft,
    "--c-ok": t.color.ok,
    "--c-down": t.color.down,
    "--f-display": t.type.display,
    "--f-body": t.type.body,
    "--f-mono": t.type.mono,
    "--t-title-size": t.type.titleSize,
    "--t-title-weight": t.type.titleWeight,
    "--t-title-tracking": t.type.titleTracking,
    "--t-title-transform": t.type.titleTransform,
    "--g-card": t.glow.card,
    "--g-accent": t.glow.accent,
    "--r-card": t.radius.card,
    "--r-pill": t.radius.pill,
    "--card-blur": t.card.blur,
    "--card-bracket": t.card.bracket,
    "--card-scan": t.card.scanlines,
    "--card-horizon": t.card.horizon,
    "--m-duration": t.motion.duration,
    "--m-ease": t.motion.ease,
    "--m-drift": t.motion.drift,
  };
}
