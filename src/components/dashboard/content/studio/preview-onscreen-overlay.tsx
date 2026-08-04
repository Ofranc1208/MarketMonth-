"use client";

import type { CSSProperties } from "react";

import {
  buildOnScreenTextLayout,
  buildOnScreenTextRenderSpec,
  isAccentTitleLine,
  splitOnScreenTextBlocks,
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
}: SceneOnScreenOverlayProps) {
  const layout = buildOnScreenTextLayout({
    onScreenText,
    sceneOrder,
    showSceneBadge: showBadges,
    roleBadge,
  });
  const spec = buildOnScreenTextRenderSpec({
    layout,
    durationSeconds,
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
        timing.animate && "studio-preview-onscreen-overlay--animate"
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
          {titleLines.map((line, i) => (
            <span
              key={`line-${i}`}
              className={cn(
                "studio-preview-onscreen-overlay__title-line",
                isAccentTitleLine(line) &&
                  "studio-preview-onscreen-overlay__title-line--accent"
              )}
              style={
                {
                  "--ost-enter-delay": `${timing.lineStartMs[i] ?? 0}ms`,
                } as CSSProperties
              }
            >
              {line}
            </span>
          ))}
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
