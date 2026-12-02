/**
 * Canonical on-screen-text (OST) layout + timing spec — single source for
 * DOM preview and ASS burn-in. Bump OST_LAYOUT_VERSION on visual/timing change.
 */

import type { OnScreenTextLayout } from "./on-screen-text-layout";

export const OST_LAYOUT_VERSION = 13;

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

/** Shorts-style title colors. Hex matches `--ost-title-*` in globals.css. */
export const OST_TITLE_COLOR_PRESET_IDS = [
  "sage",
  "yellow",
  "red",
  "cream",
  "cyan",
] as const;

export type OstTitleColorPreset = (typeof OST_TITLE_COLOR_PRESET_IDS)[number];

export const OST_DEFAULT_TITLE_COLOR: OstTitleColorPreset = "sage";

export const OST_TITLE_COLOR_PRESETS: Record<
  OstTitleColorPreset,
  { id: OstTitleColorPreset; label: string; hex: string }
> = {
  sage: { id: "sage", label: "Sage", hex: "#B8D65C" },
  yellow: { id: "yellow", label: "Yellow", hex: "#FFE14D" },
  red: { id: "red", label: "Red", hex: "#FF0033" },
  cream: { id: "cream", label: "Cream", hex: "#FAF8F4" },
  cyan: { id: "cyan", label: "Cyan", hex: "#7EECF5" },
};

const OST_CUSTOM_HEX_RE = /^#[0-9A-Fa-f]{6}$/;

export function normalizeOstTitleColorHex(
  value?: string | null
): string | null {
  const raw = (value ?? "").trim();
  if (!OST_CUSTOM_HEX_RE.test(raw)) return null;
  return raw.toUpperCase();
}

export function resolveOstTitleColorPreset(
  value?: string | null
): OstTitleColorPreset {
  const raw = (value ?? "").trim().toLowerCase();
  if (
    raw === "sage" ||
    raw === "yellow" ||
    raw === "red" ||
    raw === "cream" ||
    raw === "cyan"
  ) {
    return raw;
  }
  return OST_DEFAULT_TITLE_COLOR;
}

export function resolveOstTitleColorHex(
  preset?: string | null,
  customHex?: string | null
): string {
  return (
    normalizeOstTitleColorHex(customHex) ??
    OST_TITLE_COLOR_PRESETS[resolveOstTitleColorPreset(preset)].hex
  );
}

export type OstHeadlineWeight = "regular" | "bold";
export type OstHeadlineSize = "s" | "m" | "l";

/** Caps so H1 + newline + H2 stays within SCENE_ON_SCREEN_TEXT_MAX_CHARS (250). */
export const OST_HEADLINE_TEXT_MAX_H1 = 120;
export const OST_HEADLINE_TEXT_MAX_H2 = 129;
export const OST_DEFAULT_H2_APPEAR_OFFSET_SECONDS = 2.2;

export const OST_HEADLINE_SIZE_RATIOS: Record<OstHeadlineSize, number> = {
  s: 0.055,
  m: 0.068,
  l: 0.082,
};

export type OstHeadline = {
  text: string;
  appearAfterSeconds?: number | null;
  hideAtSeconds?: number | null;
  color?: OstTitleColorPreset | null;
  colorHex?: string | null;
  weight?: OstHeadlineWeight | null;
  size?: OstHeadlineSize | null;
};

export type OstHeadlinePair = [OstHeadline, OstHeadline];

export function resolveOstHeadlineSize(
  value?: string | null
): OstHeadlineSize {
  return value === "s" || value === "l" ? value : "m";
}

export function resolveOstHeadlineWeight(
  value?: string | null
): OstHeadlineWeight {
  return value === "regular" ? "regular" : "bold";
}

export function emptyOstHeadline(text = ""): OstHeadline {
  return {
    text,
    appearAfterSeconds: null,
    hideAtSeconds: null,
    color: "sage",
    colorHex: null,
    weight: "bold",
    size: "m",
  };
}

export const EMPTY_OST_HEADLINES: OstHeadlinePair = [
  emptyOstHeadline(),
  emptyOstHeadline(),
];

export function headlineHasText(headline?: OstHeadline | null): boolean {
  return Boolean(headline?.text?.trim());
}

export function hasOstHeadlines(
  headlines?: readonly OstHeadline[] | null
): headlines is readonly OstHeadline[] {
  return headlineHasText(headlines?.[0]) || headlineHasText(headlines?.[1]);
}

export function padOstHeadlines(
  headlines?: readonly OstHeadline[] | null
): OstHeadlinePair {
  return [
    { ...emptyOstHeadline(), ...headlines?.[0], text: headlines?.[0]?.text ?? "" },
    { ...emptyOstHeadline(), ...headlines?.[1], text: headlines?.[1]?.text ?? "" },
  ];
}

export function deriveOnScreenTextFromHeadlines(
  headlines?: readonly OstHeadline[] | null
): string {
  if (!hasOstHeadlines(headlines)) return "";
  const h1 = (headlines?.[0]?.text ?? "")
    .trim()
    .slice(0, OST_HEADLINE_TEXT_MAX_H1);
  const h2 = (headlines?.[1]?.text ?? "")
    .trim()
    .slice(0, OST_HEADLINE_TEXT_MAX_H2);
  if (!h1) return h2;
  if (!h2) return h1;
  return `${h1}\n${h2}`;
}

export function effectiveOnScreenText(scene: {
  ostHeadlines?: readonly OstHeadline[] | null;
  onScreenText?: string | null;
}): string {
  if (hasOstHeadlines(scene.ostHeadlines)) {
    return deriveOnScreenTextFromHeadlines(scene.ostHeadlines);
  }
  return (scene.onScreenText ?? "").trim();
}

export function splitOnScreenTextToHeadlines(
  onScreenText?: string | null
): OstHeadlinePair {
  const lines = (onScreenText ?? "")
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [emptyOstHeadline(), emptyOstHeadline()];
  if (lines.length === 1) {
    return [emptyOstHeadline(lines[0]!), emptyOstHeadline()];
  }
  if (lines.length === 2) {
    return [emptyOstHeadline(lines[0]!), emptyOstHeadline(lines[1]!)];
  }
  return [emptyOstHeadline(lines.join("\n")), emptyOstHeadline()];
}

export function headlinesFromIngestExtract(
  nextOst: string,
  prior: OstHeadlinePair
): OstHeadlinePair {
  if (!nextOst.trim()) return padOstHeadlines(prior);
  const lines = nextOst
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length >= 3) {
    return [emptyOstHeadline(), emptyOstHeadline()];
  }
  const seeded = splitOnScreenTextToHeadlines(nextOst);
  return [
    { ...prior[0], text: seeded[0]!.text },
    { ...prior[1], text: seeded[1]!.text },
  ];
}

export function headlinesFromScene(scene: {
  ostHeadlines?: readonly OstHeadline[] | null;
  onScreenText?: string | null;
}): OstHeadlinePair {
  if (scene.ostHeadlines && scene.ostHeadlines.length > 0) {
    return padOstHeadlines(scene.ostHeadlines);
  }
  return splitOnScreenTextToHeadlines(scene.onScreenText);
}

export function normalizeOstHeadlinesStamp(
  headlines?: readonly OstHeadline[] | null
): string | null {
  if (!hasOstHeadlines(headlines)) return null;
  return JSON.stringify(
    padOstHeadlines(headlines).map((headline) => ({
      text: headline.text.trim(),
      appear: headline.appearAfterSeconds ?? null,
      hide: headline.hideAtSeconds ?? null,
      hex: resolveOstTitleColorHex(headline.color, headline.colorHex),
      weight: resolveOstHeadlineWeight(headline.weight),
      size: resolveOstHeadlineSize(headline.size),
    }))
  );
}

export function ostHeadlinesEq(
  a?: readonly OstHeadline[] | null,
  b?: readonly OstHeadline[] | null
): boolean {
  return normalizeOstHeadlinesStamp(a) === normalizeOstHeadlinesStamp(b);
}

export const OST_HEADLINE_LOOK_IDS = [
  "two-tone-hook",
  "classic-cream",
  "yellow-punch",
  "red-impact",
  "sage-authority",
] as const;

export type OstHeadlineLookId = (typeof OST_HEADLINE_LOOK_IDS)[number];

export const OST_HEADLINE_LOOKS: Record<
  OstHeadlineLookId,
  { id: OstHeadlineLookId; label: string; h2AppearOffset: number }
> = {
  "two-tone-hook": {
    id: "two-tone-hook",
    label: "Two-tone hook",
    h2AppearOffset: 2.2,
  },
  "classic-cream": {
    id: "classic-cream",
    label: "Classic cream",
    h2AppearOffset: 2.0,
  },
  "yellow-punch": {
    id: "yellow-punch",
    label: "Yellow punch",
    h2AppearOffset: 2.3,
  },
  "red-impact": { id: "red-impact", label: "Red impact", h2AppearOffset: 2.0 },
  "sage-authority": {
    id: "sage-authority",
    label: "Sage authority",
    h2AppearOffset: 2.2,
  },
};

export function applyOstHeadlineLook(
  lookId: OstHeadlineLookId,
  pair: OstHeadlinePair
): OstHeadlinePair {
  const h1Appear = pair[0].appearAfterSeconds ?? 0.1;
  const offset = OST_HEADLINE_LOOKS[lookId].h2AppearOffset;
  const h2Appear = Number((h1Appear + offset).toFixed(2));
  const styles: Record<
    OstHeadlineLookId,
    [Pick<OstHeadline, "color" | "weight" | "size">, Pick<OstHeadline, "color" | "weight" | "size">]
  > = {
    "two-tone-hook": [
      { color: "cream", weight: "regular", size: "m" },
      { color: "yellow", weight: "bold", size: "l" },
    ],
    "classic-cream": [
      { color: "cream", weight: "bold", size: "m" },
      { color: "cream", weight: "bold", size: "m" },
    ],
    "yellow-punch": [
      { color: "cream", weight: "bold", size: "m" },
      { color: "yellow", weight: "bold", size: "l" },
    ],
    "red-impact": [
      { color: "cream", weight: "bold", size: "m" },
      { color: "red", weight: "bold", size: "l" },
    ],
    "sage-authority": [
      { color: "sage", weight: "bold", size: "m" },
      { color: "cream", weight: "regular", size: "m" },
    ],
  };
  const [s1, s2] = styles[lookId];
  return [
    { ...pair[0], ...s1, colorHex: null },
    {
      ...pair[1],
      ...s2,
      colorHex: null,
      appearAfterSeconds: h2Appear,
    },
  ];
}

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
  /**
   * Opaque hold from first-line start when Hide at is empty on the 5s
   * planning clock (appear 0.1 + hold 4.0 → fade in the last second).
   */
  minHoldMs: 4000,
  /** Planning / empty-scene duration — last ~1s is fade + clear. */
  planningDurationMs: 5000,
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
export function ostCueEq(
  a: number | null | undefined,
  b: number | null | undefined
): boolean {
  return (a ?? null) === (b ?? null);
}

export function isComposedVideoContentCurrent(input: {
  composed: {
    status?: string | null;
    ostLayoutVersion?: number | null;
    ostAnimationPreset?: string | null;
    onScreenTextUsed?: string | null;
    voiceScriptUsed?: string | null;
    ostAppearAfterUsed?: number | null;
    ostHideAtUsed?: number | null;
    ostTitleColorUsed?: string | null;
    ostTitleColorHexUsed?: string | null;
    ostHeadlinesUsed?: string | null;
  } | null | undefined;
  onScreenText: string | undefined;
  narration: string | undefined;
  ostAppearAfterSeconds?: number | null;
  ostHideAtSeconds?: number | null;
  ostTitleColor?: string | null;
  ostTitleColorHex?: string | null;
  ostHeadlines?: readonly OstHeadline[] | null;
}): boolean {
  if (!isComposedVideoVisuallyCurrent(input.composed)) return false;
  const targetText = effectiveOnScreenText({
    ostHeadlines: input.ostHeadlines,
    onScreenText: input.onScreenText,
  });
  if (!textEq(input.composed?.onScreenTextUsed, targetText)) {
    return false;
  }
  if (!textEq(input.composed?.voiceScriptUsed, input.narration)) {
    return false;
  }
  if (!ostCueEq(input.composed?.ostAppearAfterUsed, input.ostAppearAfterSeconds)) {
    return false;
  }
  if (!ostCueEq(input.composed?.ostHideAtUsed, input.ostHideAtSeconds)) {
    return false;
  }
  if (
    (input.composed?.ostHeadlinesUsed ?? null) !==
    normalizeOstHeadlinesStamp(input.ostHeadlines)
  ) {
    return false;
  }
  if (
    input.ostTitleColor != null ||
    input.ostTitleColorHex != null ||
    input.composed?.ostTitleColorUsed != null ||
    input.composed?.ostTitleColorHexUsed != null
  ) {
    const burnedHex = resolveOstTitleColorHex(
      input.composed?.ostTitleColorUsed,
      input.composed?.ostTitleColorHexUsed
    );
    const targetHex = resolveOstTitleColorHex(
      input.ostTitleColor,
      input.ostTitleColorHex
    );
    if (burnedHex !== targetHex) {
      return false;
    }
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
  lineFonts?: number[];
  lineTops?: number[];
  linePitches?: number[];
};

export function computeTitleLineFonts(
  height: number,
  sizes?: readonly OstHeadlineSize[] | null
): number[] {
  if (!sizes || sizes.length === 0) {
    return [Math.round(height * OST_LAYOUT.titleFontRatio)];
  }
  return sizes.map((size) =>
    Math.round(height * OST_HEADLINE_SIZE_RATIOS[resolveOstHeadlineSize(size)])
  );
}

export function stackTitleLineTops(
  titleTop: number,
  fonts: readonly number[]
): { tops: number[]; pitches: number[]; blockBottom: number } {
  const pitches = fonts.map((font) =>
    Math.round(font * OST_LAYOUT.titleLineHeight)
  );
  const tops: number[] = [];
  let y = titleTop;
  for (const pitch of pitches) {
    tops.push(y);
    y += pitch;
  }
  return { tops, pitches, blockBottom: y };
}

export function computeOnScreenTextMetrics(
  width: number,
  height: number,
  titleLineCount: number = 4,
  lineSizes?: readonly OstHeadlineSize[] | null
): OnScreenTextMetrics {
  const L = OST_LAYOUT;
  const marginL = Math.round(width * L.leftRatio);
  const marginR = Math.round(width * (1 - L.leftRatio - L.titleMaxWidthRatio));
  const titleFont = Math.round(height * L.titleFontRatio);
  const supportFont = Math.round(height * L.supportFontRatio);
  const linePitch = Math.round(titleFont * L.titleLineHeight);
  const supportLinePitch = Math.round(supportFont * L.supportLineHeight);
  const titleTop = Math.round(height * L.titleTopRatio);
  const fonts =
    lineSizes && lineSizes.length > 0
      ? computeTitleLineFonts(height, lineSizes)
      : Array.from({ length: Math.max(1, titleLineCount) }, () => titleFont);
  const stack = stackTitleLineTops(titleTop, fonts);
  const titleBlockBottom = stack.blockBottom;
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
    titleTop,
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
    lineFonts: stack.tops.length > 0 ? fonts : undefined,
    lineTops: stack.tops,
    linePitches: stack.pitches,
  };
}

export type OnScreenTextTiming = {
  lineStartMs: number[];
  /** Per-line opaque-until (fade-out begins). */
  lineVisibleUntilMs: number[];
  /** Per-line dialogue end (after exit fade). */
  lineEventEndMs: number[];
  entranceDurationMs: number;
  entranceFadeMs: number;
  entranceEndMs: number;
  supportStartMs: number;
  /** Opaque-until (fade-out begins). Shared clock when headlines are absent. */
  visibleUntilMs: number;
  eventEndMs: number;
  exitFadeMs: number;
  animate: boolean;
};

export type OstHeadlineTimingBlock = {
  lineCount: number;
  cues?: OnScreenTextTimingCues | null;
};

function attachLineClocks(timing: OnScreenTextTiming): OnScreenTextTiming {
  const n = Math.max(1, timing.lineStartMs.length);
  return {
    ...timing,
    lineVisibleUntilMs:
      timing.lineVisibleUntilMs?.length === n
        ? timing.lineVisibleUntilMs
        : Array.from({ length: n }, () => timing.visibleUntilMs),
    lineEventEndMs:
      timing.lineEventEndMs?.length === n
        ? timing.lineEventEndMs
        : Array.from({ length: n }, () => timing.eventEndMs),
  };
}

/** Per-scene editorial title clock. Null/omit = default stagger + hold-to-end. */
export type OnScreenTextTimingCues = {
  appearAfterSeconds?: number | null;
  hideAtSeconds?: number | null;
};

const OST_CUE_MIN_GAP_SECONDS = 0.05;

/**
 * Clamp operator cues: 0 ≤ appear < hide ≤ duration.
 * Omit stays omit so default 100ms / hold-to-end is unchanged.
 */
export function normalizeOstTimingCues(
  sceneDurationSeconds: number,
  cues?: OnScreenTextTimingCues | null
): { appearAfterSeconds: number | null; hideAtSeconds: number | null } {
  const duration = Math.max(0, sceneDurationSeconds);
  let appear =
    cues?.appearAfterSeconds != null && Number.isFinite(cues.appearAfterSeconds)
      ? cues.appearAfterSeconds
      : null;
  let hide =
    cues?.hideAtSeconds != null && Number.isFinite(cues.hideAtSeconds)
      ? cues.hideAtSeconds
      : null;

  if (appear != null) appear = Math.min(duration, Math.max(0, appear));
  if (hide != null) hide = Math.min(duration, Math.max(0, hide));

  if (appear != null && hide != null && appear >= hide) {
    if (hide <= 0) {
      appear = 0;
      hide = Math.min(duration, OST_CUE_MIN_GAP_SECONDS);
    } else {
      appear = Math.max(0, hide - OST_CUE_MIN_GAP_SECONDS);
    }
  }

  return { appearAfterSeconds: appear, hideAtSeconds: hide };
}

export function computeOnScreenTextTiming(
  sceneDurationSeconds: number,
  titleLineCount: number,
  cues?: OnScreenTextTimingCues | null,
  headlineBlocks?: OstHeadlineTimingBlock[] | null
): OnScreenTextTiming {
  if (headlineBlocks && headlineBlocks.length > 0) {
    const h1Appear =
      headlineBlocks[0]?.cues?.appearAfterSeconds ??
      cues?.appearAfterSeconds ??
      0.1;
    const resolved = headlineBlocks.map((block, index) => {
      const blockCues: OnScreenTextTimingCues = { ...block.cues };
      if (index === 1 && blockCues.appearAfterSeconds == null) {
        blockCues.appearAfterSeconds = Number(
          (h1Appear + OST_DEFAULT_H2_APPEAR_OFFSET_SECONDS).toFixed(2)
        );
      }
      return { lineCount: Math.max(1, block.lineCount), cues: blockCues };
    });
    const h2Appear = resolved[1]?.cues.appearAfterSeconds;
    if (
      resolved[0] &&
      resolved[0].cues.hideAtSeconds != null &&
      h2Appear != null &&
      resolved[0].cues.hideAtSeconds < h2Appear
    ) {
      resolved[0] = {
        ...resolved[0],
        cues: { ...resolved[0].cues, hideAtSeconds: h2Appear },
      };
    }
    const parts = resolved.map((block) =>
      computeOnScreenTextTiming(
        sceneDurationSeconds,
        block.lineCount,
        block.cues
      )
    );
    const lineStartMs = parts.flatMap((part) => part.lineStartMs);
    const lineVisibleUntilMs = parts.flatMap((part) => part.lineVisibleUntilMs);
    const lineEventEndMs = parts.flatMap((part) => part.lineEventEndMs);
    const first = parts[0]!;
    return attachLineClocks({
      ...first,
      lineStartMs,
      lineVisibleUntilMs,
      lineEventEndMs,
      entranceEndMs: Math.max(...parts.map((part) => part.entranceEndMs)),
      supportStartMs: Math.max(...parts.map((part) => part.supportStartMs)),
      visibleUntilMs: Math.max(...lineVisibleUntilMs),
      eventEndMs: Math.max(...lineEventEndMs),
    });
  }

  const durationMs = Math.max(0, Math.round(sceneDurationSeconds * 1000));
  const lines = Math.max(1, titleLineCount);
  const T = OST_TIMING;
  const normalized = normalizeOstTimingCues(sceneDurationSeconds, cues);
  const titleStartMs =
    normalized.appearAfterSeconds != null
      ? Math.round(normalized.appearAfterSeconds * 1000)
      : T.titleStartMs;

  if (durationMs < T.minAnimateMs) {
    if (normalized.hideAtSeconds == null) {
      return attachLineClocks({
        lineStartMs: Array.from({ length: lines }, () => 0),
        lineVisibleUntilMs: Array.from({ length: lines }, () => durationMs),
        lineEventEndMs: Array.from({ length: lines }, () => durationMs),
        entranceDurationMs: 0,
        entranceFadeMs: 0,
        entranceEndMs: 0,
        supportStartMs: 0,
        visibleUntilMs: durationMs,
        eventEndMs: durationMs,
        exitFadeMs: 0,
        animate: false,
      });
    }
    const hideMs = Math.round(normalized.hideAtSeconds * 1000);
    return attachLineClocks({
      lineStartMs: Array.from({ length: lines }, () => titleStartMs),
      lineVisibleUntilMs: Array.from({ length: lines }, () => hideMs),
      lineEventEndMs: Array.from({ length: lines }, () => hideMs),
      entranceDurationMs: 0,
      entranceFadeMs: 0,
      entranceEndMs: titleStartMs,
      supportStartMs: titleStartMs,
      visibleUntilMs: hideMs,
      eventEndMs: hideMs,
      exitFadeMs: 0,
      animate: false,
    });
  }

  const lineStartMs = Array.from({ length: lines }, (_, i) =>
    Math.round(titleStartMs + T.lineStaggerMs * i)
  );
  const entranceEndMs =
    lineStartMs[lines - 1]! + T.entranceDurationMs;
  const supportStartMs = entranceEndMs + T.supportDelayMs;

  let eventEndMs = Math.max(0, durationMs - T.endPaddingMs);
  let exitFadeMs: number = T.exitFadeMs;
  let visibleUntilMs = eventEndMs - exitFadeMs;

  if (normalized.hideAtSeconds != null) {
    visibleUntilMs = Math.round(normalized.hideAtSeconds * 1000);
    eventEndMs = Math.min(durationMs, visibleUntilMs + T.exitFadeMs);
    exitFadeMs = Math.max(0, eventEndMs - visibleUntilMs);
  } else {
    const holdUntilMs = lineStartMs[0]! + T.minHoldMs;
    const planningClock =
      durationMs <= T.planningDurationMs &&
      holdUntilMs + T.exitFadeMs <= durationMs;
    if (planningClock) {
      visibleUntilMs = holdUntilMs;
      eventEndMs = Math.min(durationMs, visibleUntilMs + T.exitFadeMs);
      exitFadeMs = Math.max(0, eventEndMs - visibleUntilMs);
    } else if (visibleUntilMs < supportStartMs + T.entranceDurationMs) {
      visibleUntilMs = Math.max(
        supportStartMs + T.entranceDurationMs,
        durationMs - T.endPaddingMs - exitFadeMs
      );
      eventEndMs = Math.min(durationMs, visibleUntilMs + exitFadeMs);
      visibleUntilMs = Math.max(0, eventEndMs - exitFadeMs);
    }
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

  return attachLineClocks({
    lineStartMs,
    lineVisibleUntilMs: Array.from({ length: lines }, () => visibleUntilMs),
    lineEventEndMs: Array.from({ length: lines }, () => eventEndMs),
    entranceDurationMs: T.entranceDurationMs,
    entranceFadeMs: T.entranceFadeMs,
    entranceEndMs,
    supportStartMs,
    visibleUntilMs,
    eventEndMs,
    exitFadeMs,
    animate: true,
  });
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
export function buildOstCssVariables(
  titleColorPreset?: string | null,
  titleColorHex?: string | null
): Record<string, string | number> {
  const L = OST_LAYOUT;
  const marginRightRatio = 1 - L.leftRatio - L.titleMaxWidthRatio;
  return {
    "--studio-overlay-accent": OST_COLORS.accent,
    "--ost-title-color": resolveOstTitleColorHex(
      titleColorPreset,
      titleColorHex
    ),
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

export function headlineLineSizes(
  layout: OnScreenTextLayout,
  headlines?: readonly OstHeadline[] | null
): OstHeadlineSize[] | undefined {
  if (!hasOstHeadlines(headlines)) return undefined;
  const pair = padOstHeadlines(headlines);
  const indexes = layout.titleLineHeadlineIndex;
  if (indexes && indexes.length === layout.titleLines.length) {
    return indexes.map((index) =>
      resolveOstHeadlineSize(pair[index === 1 ? 1 : 0]?.size)
    );
  }
  const h1Count = layout.titleLines.filter((_, i) => (indexes?.[i] ?? 0) === 0)
    .length;
  return layout.titleLines.map((_, i) =>
    resolveOstHeadlineSize(pair[i < h1Count ? 0 : 1]?.size)
  );
}

export function headlineBlocksFromLayout(
  layout: OnScreenTextLayout,
  headlines?: readonly OstHeadline[] | null,
  fallbackCues?: OnScreenTextTimingCues | null
): OstHeadlineTimingBlock[] | undefined {
  if (!hasOstHeadlines(headlines)) return undefined;
  const pair = padOstHeadlines(headlines);
  const indexes =
    layout.titleLineHeadlineIndex ??
    layout.titleLines.map((_, i) => (i === 0 ? 0 : 1));
  const h1Count = indexes.filter((index) => index === 0).length;
  const h2Count = indexes.filter((index) => index === 1).length;
  const blocks: OstHeadlineTimingBlock[] = [];
  if (h1Count > 0) {
    blocks.push({
      lineCount: h1Count,
      cues: {
        appearAfterSeconds:
          pair[0].appearAfterSeconds ?? fallbackCues?.appearAfterSeconds,
        hideAtSeconds: pair[0].hideAtSeconds ?? fallbackCues?.hideAtSeconds,
      },
    });
  }
  if (h2Count > 0) {
    blocks.push({
      lineCount: h2Count,
      cues: {
        appearAfterSeconds: pair[1].appearAfterSeconds,
        hideAtSeconds: pair[1].hideAtSeconds,
      },
    });
  }
  return blocks.length > 0 ? blocks : undefined;
}

export function buildOnScreenTextRenderSpec(input: {
  layout: OnScreenTextLayout;
  durationSeconds: number;
  width?: number;
  height?: number;
  ostAppearAfterSeconds?: number | null;
  ostHideAtSeconds?: number | null;
  ostTitleColor?: string | null;
  ostTitleColorHex?: string | null;
  ostHeadlines?: readonly OstHeadline[] | null;
}): OnScreenTextRenderSpec | null {
  if (!input.layout.title && !hasOstHeadlines(input.ostHeadlines)) return null;

  const titleLines = input.layout.titleLines.filter((l) => l.trim().length > 0);
  if (titleLines.length === 0) return null;

  const width = input.width ?? 1080;
  const height = input.height ?? 1920;
  const fallbackCues = {
    appearAfterSeconds: input.ostAppearAfterSeconds,
    hideAtSeconds: input.ostHideAtSeconds,
  };
  const lineSizes = headlineLineSizes(input.layout, input.ostHeadlines);
  const metrics = computeOnScreenTextMetrics(
    width,
    height,
    titleLines.length,
    lineSizes
  );
  const timing = computeOnScreenTextTiming(
    input.durationSeconds,
    titleLines.length,
    fallbackCues,
    headlineBlocksFromLayout(input.layout, input.ostHeadlines, fallbackCues)
  );

  const cssVariables: Record<string, string | number> = {
    ...buildOstCssVariables(input.ostTitleColor, input.ostTitleColorHex),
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
