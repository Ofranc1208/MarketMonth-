/**
 * Canonical on-screen-text (OST) layout + timing spec — single source for
 * DOM preview and ASS burn-in. Bump OST_LAYOUT_VERSION on visual/timing change.
 */

import type { OnScreenTextLayout } from "./on-screen-text-layout";

export const OST_LAYOUT_VERSION = 8;

export type OstAnimationPreset = "static" | "stagger-fade-slide";
export const OST_DEFAULT_ANIMATION_PRESET: OstAnimationPreset =
  "stagger-fade-slide";

/** ASS Fontname — must match stageComposeFont / libass fontsdir nameID 1. */
export const OST_FONT_FAMILY = "Bricolage Grotesque 96pt ExtraBold";

export const OST_COLORS = {
  primary: "#FAF8F4",
  accent: "#9AAB6E",
  disclaimer: "#B8E0EB",
  roleBadgeBg: "#1C1C1C",
} as const;

/** Normalized layout targets @ 1080×1920 reference. */
export const OST_LAYOUT = {
  leftRatio: 0.075,
  badgeTopRatio: 0.05,
  titleTopRatio: 0.12,
  titleMaxWidthRatio: 0.575,
  titleFontRatio: 0.068,
  /** >1 so title lines breathe; 0.93 was visually stacked. */
  titleLineHeight: 1.08,
  supportFontRatio: 0.0315,
  supportLineHeight: 1.25,
  /** Short accent rule only — must not constrain support text width. */
  ruleWidthRatio: 0.11,
  ruleThicknessRatio: 0.0016,
  ruleGapRatio: 0.012,
  supportGapRatio: 0.014,
  /** Distance from bottom edge — keep disclaimer neat on the floor. */
  disclaimerBottomRatio: 0.035,
  disclaimerFontRatio: 0.018,
  badgeFontRatio: 0.019,
} as const;

/**
 * Entrance pace ~25% slower than v7.
 * End cushion (endPadding+exitFade) ~20% tighter so opaque hold runs later.
 * Single SoT for DOM CSS vars + ASS \fad/\move — do not duplicate elsewhere.
 */
export const OST_TIMING = {
  titleStartMs: 100,
  lineStaggerMs: 113,
  entranceDurationMs: 350,
  entranceFadeMs: 275,
  entranceSlidePx: 20,
  supportDelayMs: 225,
  exitFadeMs: 450,
  /** Was 150; with exitFade 450, total end cushion 600→480 (−20%). */
  endPaddingMs: 30,
  /** Scenes shorter than this use static full-duration text. */
  minAnimateMs: 2000,
} as const;

export function resolveOstAnimationPreset(
  envValue?: string | null
): OstAnimationPreset {
  const raw =
    envValue !== undefined && envValue !== null
      ? envValue
      : typeof process !== "undefined"
        ? process.env.MM_OST_ANIMATION
        : undefined;
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "static") return "static";
  if (v === "stagger" || v === "stagger-fade-slide") return "stagger-fade-slide";
  return OST_DEFAULT_ANIMATION_PRESET;
}

export function ostProvenanceMatches(composed: {
  ostLayoutVersion?: number | null;
  ostAnimationPreset?: string | null;
} | null | undefined): boolean {
  if (!composed) return false;
  if (composed.ostLayoutVersion !== OST_LAYOUT_VERSION) return false;
  if (composed.ostAnimationPreset !== resolveOstAnimationPreset()) return false;
  return true;
}

export function isComposedVideoVisuallyCurrent(composed: {
  status?: string | null;
  ostLayoutVersion?: number | null;
  ostAnimationPreset?: string | null;
} | null | undefined): boolean {
  if (!composed || composed.status !== "succeeded") return false;
  return ostProvenanceMatches(composed);
}

function textEq(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a ?? "").trim() === (b ?? "").trim();
}

/**
 * Preview currency: layout-current AND burned-in text matches the target
 * (draft preferred). Strict — missing *Used stamps fail when target is non-empty.
 */
export function isComposedVideoContentCurrent(input: {
  composed: {
    status?: string | null;
    ostLayoutVersion?: number | null;
    ostAnimationPreset?: string | null;
    onScreenTextUsed?: string | null;
    voiceScriptUsed?: string | null;
  } | null | undefined;
  onScreenText: string | undefined;
  narration: string | undefined;
}): boolean {
  if (!isComposedVideoVisuallyCurrent(input.composed)) return false;
  if (!textEq(input.composed?.onScreenTextUsed, input.onScreenText)) {
    return false;
  }
  if (!textEq(input.composed?.voiceScriptUsed, input.narration)) {
    return false;
  }
  return true;
}

export type OnScreenTextMetrics = {
  marginL: number;
  marginR: number;
  badgeTop: number;
  titleTop: number;
  titleFont: number;
  supportFont: number;
  disclaimerFont: number;
  linePitch: number;
  supportLinePitch: number;
  ruleTop: number;
  ruleWidth: number;
  ruleThickness: number;
  supportTop: number;
  disclaimerBottom: number;
  badgeFont: number;
};

export function computeOnScreenTextMetrics(
  width: number,
  height: number,
  titleLineCount: number = 4
): OnScreenTextMetrics {
  const L = OST_LAYOUT;
  const marginL = Math.round(width * L.leftRatio);
  const marginR = Math.round(width * (1 - L.leftRatio - L.titleMaxWidthRatio));
  const titleFont = Math.round(height * L.titleFontRatio);
  const supportFont = Math.round(height * L.supportFontRatio);
  const linePitch = Math.round(titleFont * L.titleLineHeight);
  const supportLinePitch = Math.round(supportFont * L.supportLineHeight);
  const titleBlockBottom =
    Math.round(height * L.titleTopRatio) + titleLineCount * linePitch;
  const ruleTop = titleBlockBottom + Math.round(height * L.ruleGapRatio);
  const ruleThickness = Math.max(
    1,
    Math.round(height * L.ruleThicknessRatio)
  );
  const supportTop =
    ruleTop + ruleThickness + Math.round(height * L.supportGapRatio);

  return {
    marginL,
    marginR,
    badgeTop: Math.round(height * L.badgeTopRatio),
    titleTop: Math.round(height * L.titleTopRatio),
    titleFont,
    supportFont,
    disclaimerFont: Math.round(height * L.disclaimerFontRatio),
    linePitch,
    supportLinePitch,
    ruleTop,
    ruleWidth: Math.round(width * L.ruleWidthRatio),
    ruleThickness,
    supportTop,
    disclaimerBottom: Math.round(height * L.disclaimerBottomRatio),
    badgeFont: Math.round(height * L.badgeFontRatio),
  };
}

export type OnScreenTextTiming = {
  lineStartMs: number[];
  entranceDurationMs: number;
  entranceFadeMs: number;
  entranceEndMs: number;
  supportStartMs: number;
  /** Opaque-until (fade-out begins). */
  visibleUntilMs: number;
  eventEndMs: number;
  exitFadeMs: number;
  animate: boolean;
};

export function computeOnScreenTextTiming(
  sceneDurationSeconds: number,
  titleLineCount: number
): OnScreenTextTiming {
  const durationMs = Math.max(0, Math.round(sceneDurationSeconds * 1000));
  const lines = Math.max(1, titleLineCount);
  const T = OST_TIMING;

  if (durationMs < T.minAnimateMs) {
    return {
      lineStartMs: Array.from({ length: lines }, () => 0),
      entranceDurationMs: 0,
      entranceFadeMs: 0,
      entranceEndMs: 0,
      supportStartMs: 0,
      visibleUntilMs: durationMs,
      eventEndMs: durationMs,
      exitFadeMs: 0,
      animate: false,
    };
  }

  const lineStartMs = Array.from({ length: lines }, (_, i) =>
    Math.round(T.titleStartMs + T.lineStaggerMs * i)
  );
  const entranceEndMs =
    lineStartMs[lines - 1]! + T.entranceDurationMs;
  const supportStartMs = entranceEndMs + T.supportDelayMs;

  let eventEndMs = Math.max(0, durationMs - T.endPaddingMs);
  let exitFadeMs: number = T.exitFadeMs;
  let visibleUntilMs = eventEndMs - exitFadeMs;

  if (visibleUntilMs < supportStartMs + T.entranceDurationMs) {
    visibleUntilMs = Math.max(
      supportStartMs + T.entranceDurationMs,
      durationMs - T.endPaddingMs - exitFadeMs
    );
    eventEndMs = Math.min(durationMs, visibleUntilMs + exitFadeMs);
    visibleUntilMs = Math.max(0, eventEndMs - exitFadeMs);
  }

  if (eventEndMs > durationMs) {
    eventEndMs = durationMs;
    exitFadeMs = Math.max(0, eventEndMs - visibleUntilMs);
  }
  if (visibleUntilMs > durationMs) {
    visibleUntilMs = durationMs;
    exitFadeMs = 0;
    eventEndMs = durationMs;
  }

  return {
    lineStartMs,
    entranceDurationMs: T.entranceDurationMs,
    entranceFadeMs: T.entranceFadeMs,
    entranceEndMs,
    supportStartMs,
    visibleUntilMs,
    eventEndMs,
    exitFadeMs,
    animate: true,
  };
}

/** Whole-line accent — only the standalone “magnesium” line is green. */
export function isAccentTitleLine(line: string): boolean {
  return line.trim().toLowerCase() === "magnesium";
}

export type OnScreenTextRenderSpec = {
  layout: OnScreenTextLayout;
  metrics: OnScreenTextMetrics;
  timing: OnScreenTextTiming;
  width: number;
  height: number;
  cssVariables: Record<string, string | number>;
};

/** Ratio-based CSS variables for DOM preview (container-type: size). */
export function buildOstCssVariables(): Record<string, string | number> {
  const L = OST_LAYOUT;
  const marginRightRatio = 1 - L.leftRatio - L.titleMaxWidthRatio;
  return {
    "--studio-overlay-accent": OST_COLORS.accent,
    "--ost-font-family": OST_FONT_FAMILY,
    "--ost-left-ratio": L.leftRatio,
    "--ost-margin-right-ratio": marginRightRatio,
    "--ost-badge-top-ratio": L.badgeTopRatio,
    "--ost-title-top-ratio": L.titleTopRatio,
    "--ost-title-font-ratio": L.titleFontRatio,
    "--ost-title-line-height": L.titleLineHeight,
    "--ost-support-font-ratio": L.supportFontRatio,
    "--ost-support-line-height": L.supportLineHeight,
    "--ost-rule-width-ratio": L.ruleWidthRatio,
    "--ost-rule-thickness-ratio": L.ruleThicknessRatio,
    "--ost-rule-gap-ratio": L.ruleGapRatio,
    "--ost-support-gap-ratio": L.supportGapRatio,
    "--ost-disclaimer-bottom-ratio": L.disclaimerBottomRatio,
    "--ost-slide": `${OST_TIMING.entranceSlidePx}px`,
  };
}

export function buildOnScreenTextRenderSpec(input: {
  layout: OnScreenTextLayout;
  durationSeconds: number;
  width?: number;
  height?: number;
}): OnScreenTextRenderSpec | null {
  if (!input.layout.title) return null;

  const titleLines = input.layout.titleLines.filter((l) => l.trim().length > 0);
  if (titleLines.length === 0) return null;

  const width = input.width ?? 1080;
  const height = input.height ?? 1920;
  const metrics = computeOnScreenTextMetrics(
    width,
    height,
    titleLines.length
  );
  const timing = computeOnScreenTextTiming(
    input.durationSeconds,
    titleLines.length
  );

  const cssVariables: Record<string, string | number> = {
    ...buildOstCssVariables(),
    "--ost-enter-dur": `${timing.entranceDurationMs || OST_TIMING.entranceDurationMs}ms`,
    "--ost-exit-dur": `${timing.exitFadeMs}ms`,
    "--ost-exit-delay": `${Math.max(0, timing.visibleUntilMs)}ms`,
    "--ost-support-delay": `${timing.supportStartMs}ms`,
  };

  return {
    layout: input.layout,
    metrics,
    timing,
    width,
    height,
    cssVariables,
  };
}
