"use client";

import type { CSSProperties } from "react";

import {
  buildOnScreenTextLayout,
  buildOnScreenTextRenderSpec,
  hasOstHeadlines,
  isAccentTitleLine,
  OST_HEADLINE_SIZE_RATIOS,
  padOstHeadlines,
  resolveOstHeadlineSize,
  resolveOstHeadlineWeight,
  resolveOstTitleColorHex,
  splitOnScreenTextBlocks,
  type OstHeadline,
} from "@/brain/content-studio";
import { cn } from "@/lib/utils";

export { splitOnScreenTextBlocks };
export { resolveSceneRoleBadge } from "@/brain/content-studio/on-screen-text-layout";

export type SceneOnScreenOverlayProps = {
  onScreenText: string;
  sceneOrder?: number;
  roleBadge?: string | null;
  /** Opt-in — Scene/role chips off by default (product frame). */
  showBadges?: boolean;
  compact?: boolean;
  durationSeconds?: number;
  ostAppearAfterSeconds?: number | null;
  ostHideAtSeconds?: number | null;
  ostTitleColor?: string | null;
  ostTitleColorHex?: string | null;
  ostHeadlines?: readonly OstHeadline[] | null;
  /** Preview-only — keep titles opaque (no appear/hide clock). */
  hold?: boolean;
};

/**
 * DOM approx of ASS burn-in — uses buildOnScreenTextRenderSpec (shared geometry/timing).
 */
export function SceneOnScreenOverlay({
  onScreenText,
  sceneOrder = 0,
  roleBadge,
  showBadges = false,
  compact,
  durationSeconds = 6,
  ostAppearAfterSeconds,
  ostHideAtSeconds,
  ostTitleColor,
  ostTitleColorHex,
  ostHeadlines,
  hold = false,
}: SceneOnScreenOverlayProps) {
  const layout = buildOnScreenTextLayout({
    onScreenText,
    sceneOrder,
    showSceneBadge: showBadges,
    roleBadge,
    ostHeadlines,
  });
  const spec = buildOnScreenTextRenderSpec({
    layout,
    durationSeconds,
    ostAppearAfterSeconds,
    ostHideAtSeconds,
    ostTitleColor,
    ostTitleColorHex,
    ostHeadlines,
  });
  if (!spec) return null;

  const { timing } = spec;
  const titleLines = layout.titleLines.filter((l) => l.trim().length > 0);
  const supportLines = layout.supportLines;

  return (
    <div
      className={cn(
        "studio-preview-onscreen-overlay",
        compact && "studio-preview-onscreen-overlay--compact",
        timing.animate && !hold && "studio-preview-onscreen-overlay--animate"
      )}
      data-testid="studio-preview-onscreen-overlay"
      style={spec.cssVariables as CSSProperties}
      aria-hidden
    >
      <div className="studio-preview-onscreen-overlay__stack">
        {layout.showSceneBadge ? (
          <div
            className="studio-preview-onscreen-overlay__badges"
            data-testid="studio-preview-onscreen-badges"
          >
            <span className="studio-preview-onscreen-overlay__badge studio-preview-onscreen-overlay__badge--scene">
              {layout.sceneLabel}
            </span>
            <span className="studio-preview-onscreen-overlay__badge studio-preview-onscreen-overlay__badge--role">
              {layout.roleBadge}
            </span>
          </div>
        ) : null}
        <div className="studio-preview-onscreen-overlay__title">
          {titleLines.map((line, i) => {
            const pair = hasOstHeadlines(ostHeadlines)
              ? padOstHeadlines(ostHeadlines)
              : null;
            const headlineIndex = layout.titleLineHeadlineIndex?.[i] ?? 0;
            const headline = pair?.[headlineIndex === 1 ? 1 : 0];
            const size = resolveOstHeadlineSize(headline?.size);
            const weight = resolveOstHeadlineWeight(headline?.weight);
            return (
              <span
                key={`line-${i}`}
                className={cn(
                  "studio-preview-onscreen-overlay__title-line",
                  !pair &&
                    isAccentTitleLine(line) &&
                    "studio-preview-onscreen-overlay__title-line--accent"
                )}
                style={
                  {
                    "--ost-enter-delay": `${timing.lineStartMs[i] ?? 0}ms`,
                    "--ost-exit-delay": `${timing.lineVisibleUntilMs[i] ?? timing.visibleUntilMs}ms`,
                    ...(headline
                      ? {
                          "--ost-line-font-ratio":
                            OST_HEADLINE_SIZE_RATIOS[size],
                          "--ost-line-weight": weight === "regular" ? 600 : 800,
                          "--ost-line-color": resolveOstTitleColorHex(
                            headline.color ?? ostTitleColor,
                            headline.colorHex ?? ostTitleColorHex
                          ),
                        }
                      : {}),
                  } as CSSProperties
                }
              >
                {line}
              </span>
            );
          })}
        </div>
        {supportLines.length > 0 ? (
          <div className="studio-preview-onscreen-overlay__support">
            {supportLines.map((line, i) => (
              <span
                key={`support-${i}`}
                className="studio-preview-onscreen-overlay__support-line"
              >
                {line}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      {layout.disclaimer ? (
        <p className="studio-preview-onscreen-overlay__disclaimer">
          {layout.disclaimer}
        </p>
      ) : null}
    </div>
  );
}
