import type { ComposeSceneTitleOverlay } from "../compose-scene-video.types";
import {
  buildOnScreenTextRenderSpec,
  hasOstHeadlines,
  isAccentTitleLine,
  OST_COLORS,
  OST_FONT_FAMILY,
  OST_HEADLINE_SIZE_RATIOS,
  OST_TIMING,
  padOstHeadlines,
  resolveOstHeadlineSize,
  resolveOstHeadlineWeight,
  resolveOstTitleColorHex,
  type OstAnimationPreset,
} from "@/brain/content-studio/on-screen-text-spec";
import type { OnScreenTextLayout } from "@/brain/content-studio/on-screen-text-layout";

/**
 * Escape ASS dialogue text. Only newline → \N; braces are stripped (libass
 * renders stray braces literally, and valid override-looking braces would be
 * interpreted — stripping is safer than backslash-littering).
 */
export function escapeAss(text: string): string {
  return text.replace(/\{/g, "").replace(/\}/g, "").replace(/\n/g, "\\N");
}

export function formatAssTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const whole = Math.floor(sec);
  const cs = Math.min(99, Math.floor((sec - whole) * 100));
  return `${h}:${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function msToSeconds(ms: number): number {
  return ms / 1000;
}

function assColor(hex: string): string {
  const h = hex.replace("#", "");
  const r = h.slice(0, 2);
  const g = h.slice(2, 4);
  const b = h.slice(4, 6);
  return `&H00${b}${g}${r}`;
}

function titleLineBody(
  line: string,
  primary: string,
  accent: string
): string {
  if (isAccentTitleLine(line)) {
    return `{\\c${accent}&}${escapeAss(line)}{\\c${primary}&}`;
  }
  return escapeAss(line);
}

function overlayLayoutFromRequest(
  overlay: ComposeSceneTitleOverlay
): OnScreenTextLayout {
  const titleLines = overlay.titleLines.filter((l) => l.trim().length > 0);
  const supportLines =
    overlay.supportingLines?.filter((l) => l.trim().length > 0) ??
    (overlay.supportingText?.trim()
      ? overlay.supportingText.split("\n").map((l) => l.trim()).filter(Boolean)
      : []);
  const accentLine =
    titleLines.find((l) => isAccentTitleLine(l)) ??
    (overlay.accentLine?.trim() || null);

  const h1Count = overlay.headlines?.[0]?.text
    ?.split("\n")
    .map((line) => line.trim())
    .filter(Boolean).length;
  return {
    title: titleLines.join("\n"),
    titleLines,
    titleLineHeadlineIndex:
      overlay.headlines && h1Count != null
        ? titleLines.map((_, i) => (i < h1Count ? 0 : 1))
        : undefined,
    support: overlay.supportingText,
    supportLines,
    disclaimer: overlay.disclaimer,
    accentLine,
    accentWord: accentLine ?? overlay.accentWord ?? null,
    sceneLabel: overlay.sceneLabel?.trim() ?? "",
    roleBadge: overlay.roleBadge?.trim().toLowerCase() ?? "hook",
    showSceneBadge: overlay.showSceneBadge === true,
  };
}

/**
 * ASS overlay — geometry + timing from buildOnScreenTextRenderSpec only.
 */
export function buildTitleAssOverlay(input: {
  overlay: ComposeSceneTitleOverlay;
  durationSeconds: number;
  width: number;
  height: number;
  fontFamily?: string;
  animationPreset?: OstAnimationPreset;
}): string {
  const { overlay, durationSeconds, width, height } = input;
  const font = input.fontFamily?.trim() || OST_FONT_FAMILY;
  const preset = input.animationPreset ?? "stagger-fade-slide";

  const layout = overlayLayoutFromRequest(overlay);
  const spec = buildOnScreenTextRenderSpec({
    layout,
    durationSeconds,
    width,
    height,
    ostAppearAfterSeconds: overlay.appearAfterSeconds,
    ostHideAtSeconds: overlay.hideAtSeconds,
    ostTitleColor: overlay.titleColorPreset,
    ostTitleColorHex: overlay.titleColorHex,
    ostHeadlines: overlay.headlines,
  });
  if (!spec) return "";

  const { metrics, timing } = spec;
  const titleLines = layout.titleLines;
  const supportLines = layout.supportLines;
  const animate = preset !== "static" && timing.animate;

  const primary = assColor(
    resolveOstTitleColorHex(overlay.titleColorPreset, overlay.titleColorHex)
  );
  const accent = assColor(OST_COLORS.accent);
  const dim = assColor(OST_COLORS.disclaimer);
  const roleBadgeColor = assColor("#FFFFFF");
  const roleBadgeBack = assColor(OST_COLORS.roleBadgeBg);

  const {
    marginL,
    marginR,
    badgeTop,
    titleTop,
    titleFont,
    supportFont,
    disclaimerFont,
    linePitch,
    ruleTop,
    ruleWidth,
    ruleThickness,
    supportTop,
    disclaimerBottom,
    badgeFont,
  } = metrics;

  const slide = OST_TIMING.entranceSlidePx;
  const fullEnd = formatAssTime(durationSeconds);
  const titleEnd = animate
    ? formatAssTime(msToSeconds(timing.eventEndMs))
    : fullEnd;
  const supportEnd = titleEnd;

  const dialogue: string[] = [];
  const showBadges =
    layout.showSceneBadge && Boolean(layout.sceneLabel.trim());

  const styleLines = [
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
  ];
  if (showBadges) {
    styleLines.push(
      `Style: BadgeScene,${font},${badgeFont},${primary},&H000000FF,&H00000000,${accent},1,0,0,0,100,100,0,0,1,0,1,7,${marginL},${marginR},${badgeTop},1`,
      `Style: BadgeRole,${font},${badgeFont},${roleBadgeColor},&H000000FF,&H00000000,${roleBadgeBack},0,0,0,0,100,100,0,0,1,0,1,7,${marginL},${marginR},${badgeTop},1`
    );
  }
  styleLines.push(
    `Style: Title,${font},${titleFont},${primary},&H000000FF,&H00000000,&H40000000,1,0,0,0,100,100,-1,0,1,0,1,7,${marginL},${marginR},${titleTop},1`,
    `Style: Support,${font},${supportFont},${primary},&H000000FF,&H00000000,&H40000000,0,0,0,0,100,100,0,0,1,0,1,7,${marginL},${marginR},${supportTop},1`,
    `Style: Rule,${font},${Math.max(1, ruleThickness)},${accent},&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,${marginL},${marginR},${ruleTop},1`,
    `Style: Disclaimer,${font},${disclaimerFont},${dim},&H000000FF,&H00000000,&H40000000,0,0,0,0,100,100,0,0,1,0,1,2,${Math.round(width * 0.08)},${Math.round(width * 0.08)},${disclaimerBottom},1`
  );

  if (showBadges) {
    dialogue.push(
      `Dialogue: 0,0:00:00.00,${fullEnd},BadgeScene,,${marginL},${marginR},${badgeTop},,${escapeAss(layout.sceneLabel.trim())}`
    );
    dialogue.push(
      `Dialogue: 0,0:00:00.00,${fullEnd},BadgeRole,,${marginL + Math.round(ruleWidth * 0.55)},${marginR},${badgeTop},,${escapeAss(layout.roleBadge)}`
    );
  }

  const pair = hasOstHeadlines(overlay.headlines)
    ? padOstHeadlines(overlay.headlines)
    : null;

  titleLines.forEach((line, i) => {
    const y = metrics.lineTops?.[i] ?? titleTop + i * linePitch;
    const headlineIndex = layout.titleLineHeadlineIndex?.[i] ?? 0;
    const headline = pair?.[headlineIndex === 1 ? 1 : 0];
    const lineHex = headline
      ? resolveOstTitleColorHex(
          headline.color ?? overlay.titleColorPreset,
          headline.colorHex ?? overlay.titleColorHex
        )
      : resolveOstTitleColorHex(
          overlay.titleColorPreset,
          overlay.titleColorHex
        );
    const linePrimary = assColor(lineHex);
    const lineFont =
      metrics.lineFonts?.[i] ??
      (headline
        ? Math.round(
            height *
              OST_HEADLINE_SIZE_RATIOS[resolveOstHeadlineSize(headline.size)]
          )
        : titleFont);
    const lineBold =
      headline && resolveOstHeadlineWeight(headline.weight) === "regular"
        ? 0
        : 1;
    const styleTags = pair
      ? `\\c${linePrimary}&\\fs${lineFont}\\b${lineBold}`
      : "";
    const body = pair
      ? escapeAss(line)
      : titleLineBody(line, primary, accent);
    if (!body) return;
    const lineEnd = animate
      ? formatAssTime(
          msToSeconds(
            timing.lineEventEndMs[i] ?? timing.eventEndMs
          )
        )
      : fullEnd;
    if (animate) {
      const startMs =
        timing.lineStartMs[i] ??
        timing.lineStartMs[timing.lineStartMs.length - 1]!;
      const start = formatAssTime(msToSeconds(startMs));
      const tags = `{\\fad(${timing.entranceFadeMs},${timing.exitFadeMs})\\move(${marginL},${y + slide},${marginL},${y},0,${timing.entranceDurationMs})${styleTags}}`;
      dialogue.push(
        `Dialogue: 0,${start},${lineEnd},Title,,${marginL},${marginR},0,,${tags}${body}`
      );
    } else {
      const staticTags = styleTags ? `{${styleTags}}` : "";
      dialogue.push(
        `Dialogue: 0,0:00:00.00,${lineEnd},Title,,${marginL},${marginR},${y},,${staticTags}${body}`
      );
    }
  });

  if (ruleWidth > 0) {
    const ruleY = ruleTop;
    const ruleBody = `{\\p1\\bord0\\shad0\\c${accent}&\\1a&H00}m 0 0 l ${ruleWidth} 0{\\p0}`;
    dialogue.push(
      `Dialogue: 0,0:00:00.00,${fullEnd},Rule,,${marginL},${marginR},${ruleY},,${ruleBody}`
    );
  }

  if (supportLines.length > 0) {
    const supportBody = supportLines
      .map((line) => escapeAss(line))
      .join("\\N");
    if (animate) {
      const start = formatAssTime(msToSeconds(timing.supportStartMs));
      const tags = `{\\fad(${timing.entranceFadeMs},${timing.exitFadeMs})\\move(${marginL},${supportTop + slide},${marginL},${supportTop},0,${timing.entranceDurationMs})}`;
      dialogue.push(
        `Dialogue: 0,${start},${supportEnd},Support,,${marginL},${marginR},0,,${tags}${supportBody}`
      );
    } else {
      dialogue.push(
        `Dialogue: 0,0:00:00.00,${supportEnd},Support,,${marginL},${marginR},${supportTop},,${supportBody}`
      );
    }
  }

  if (overlay.disclaimer?.trim()) {
    dialogue.push(
      `Dialogue: 0,0:00:00.00,${fullEnd},Disclaimer,,${Math.round(width * 0.08)},${Math.round(width * 0.08)},${disclaimerBottom},,${escapeAss(overlay.disclaimer.trim())}`
    );
  }

  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    ...styleLines,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...dialogue,
    "",
  ].join("\n");
}
