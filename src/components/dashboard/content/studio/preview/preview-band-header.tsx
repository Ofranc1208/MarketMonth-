"use client";

import { Maximize2 } from "lucide-react";

import { formatPreviewClock } from "./resolve-overlay-duration";
import type { ResolvedPreviewMedia } from "./resolve-preview-media";

type PreviewBandHeaderProps = {
  media: ResolvedPreviewMedia;
  aspectRatio: string | null | undefined;
  packageDurationSeconds: number;
  researchRequired: boolean;
  canZoomStill: boolean;
  canZoomVeo: boolean;
  onZoomStill: () => void;
  onZoomVeo: () => void;
};

export function PreviewBandHeader({
  media,
  aspectRatio,
  packageDurationSeconds,
  researchRequired,
  canZoomStill,
  canZoomVeo,
  onZoomStill,
  onZoomVeo,
}: PreviewBandHeaderProps) {
  const {
    showingComposed,
    showingVeo,
    draftAvSynced,
    composedIsStale,
    composedIsOutdatedByContent,
    composedUrl,
    composedDurationSeconds,
  } = media;
  const composedOutdated = composedIsStale || composedIsOutdatedByContent;

  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/50 px-2.5 py-1">
      <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-text-muted">
        Visual preview · draft
        {showingComposed
          ? composedDurationSeconds == null
            ? " · Final Scene · duration Unverified"
            : ` · Final Scene · ${composedDurationSeconds.toFixed(2)}s`
          : showingVeo
            ? media.veoIsPrevious
              ? " · Previous motion clip (still or prompt changed)"
              : draftAvSynced
              ? " · Synced draft (motion + VO) — Retry Scene MP4 for final"
              : " · Previewing raw motion — final scene unavailable"
            : composedOutdated
              ? " · Outdated MP4 — Recompose required"
              : null}
      </p>
      <div className="flex items-center gap-2">
        {showingComposed && composedUrl ? (
          <a
            href={composedUrl}
            target="_blank"
            rel="noreferrer"
            download
            className="text-[10px] text-text-secondary underline-offset-2 hover:underline"
            data-testid="studio-preview-composed-download"
            title="Download scene MP4 with titles and voice burned in"
          >
            Download scene MP4
          </a>
        ) : null}
        {showingVeo && media.veoUrl && !draftAvSynced ? (
          <a
            href={media.veoUrl}
            target="_blank"
            rel="noreferrer"
            download
            className="text-[10px] text-text-secondary underline-offset-2 hover:underline"
            data-testid="studio-preview-native-audio-download"
            title="Download the clip the preview is playing, including its soundtrack"
          >
            Download this clip
          </a>
        ) : null}
        {!showingComposed && !(showingVeo && media.veoUrl && !draftAvSynced) ? (
          <p
            className="text-[10px] text-text-muted"
            data-testid="studio-preview-compose-download-hint"
          >
            Use Retry Scene MP4 to download with titles + voice
          </p>
        ) : null}
        {canZoomStill ? (
          <button
            type="button"
            className="rounded p-0.5 text-text-muted transition-colors hover:bg-black/5 hover:text-foreground"
            aria-label="Zoom preview image"
            title="Zoom image"
            data-testid="studio-preview-zoom"
            onClick={onZoomStill}
          >
            <Maximize2 className="h-3 w-3" aria-hidden />
          </button>
        ) : null}
        {canZoomVeo ? (
          <button
            type="button"
            className="rounded p-0.5 text-text-muted transition-colors hover:bg-black/5 hover:text-foreground"
            aria-label="Expand motion preview"
            title="Expand motion preview"
            data-testid="studio-preview-zoom"
            onClick={onZoomVeo}
          >
            <Maximize2 className="h-3 w-3" aria-hidden />
          </button>
        ) : null}
        <p className="text-[10px] tabular-nums text-text-muted">
          {aspectRatio ?? "—"} · {formatPreviewClock(packageDurationSeconds)}
          {researchRequired ? " · research" : ""}
        </p>
      </div>
    </div>
  );
}
