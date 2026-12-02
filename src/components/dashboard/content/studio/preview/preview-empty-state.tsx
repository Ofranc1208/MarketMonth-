"use client";

import type { ContentFormatPackage } from "@/brain/content-studio";

type PreviewEmptyStateProps = {
  pkg: ContentFormatPackage | null;
  isShort: boolean;
  headline: string;
  narration?: string;
  visualPrompt?: string;
  assetType?: string | null;
  canImportStill?: boolean;
};

/** Shown only when there is no frame media and no DOM OST overlay. */
export function PreviewEmptyState({
  pkg,
  isShort,
  headline,
  narration,
  visualPrompt,
  assetType,
  canImportStill = false,
}: PreviewEmptyStateProps) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2.5 text-center">
      <p className="text-[8px] uppercase tracking-[0.16em] text-white/55">
        {pkg?.formatId === "youtube_video" ? "YouTube Video" : "YouTube Short"}
      </p>
      <p className="max-w-[94%] line-clamp-3 font-heading text-xs font-semibold leading-snug tracking-tight sm:text-sm">
        {headline}
      </p>
      <p className="max-w-[92%] line-clamp-2 text-[10px] leading-relaxed text-white/75">
        {narration ? narration : "Select a scene to preview narration."}
      </p>
      {visualPrompt ? (
        <p
          className="mt-1 max-w-[94%] line-clamp-2 text-[9px] leading-snug text-white/50"
          data-testid="studio-preview-scene-visual"
        >
          Visual: {visualPrompt}
        </p>
      ) : pkg?.imagePrompt ? (
        <p
          className="mt-1 max-w-[94%] line-clamp-2 text-[9px] leading-snug text-white/50"
          data-testid="studio-preview-image-prompt"
        >
          Visual: {pkg.imagePrompt}
        </p>
      ) : null}
      {canImportStill ? (
        <p
          className="mt-1 max-w-[94%] text-[9px] leading-snug text-white/55"
          data-testid="studio-preview-import-hint"
        >
          Drop a vertical PNG or JPEG to use your image
        </p>
      ) : null}
      {isShort && assetType ? (
        <p
          className="text-[9px] uppercase tracking-[0.12em] text-white/40"
          data-testid="studio-preview-scene-asset-type"
        >
          {assetType}
        </p>
      ) : null}
      {pkg?.formatId === "youtube_short" && pkg.voiceoverPrompt ? (
        <p
          className="max-w-[94%] line-clamp-1 text-[9px] leading-snug text-white/40"
          data-testid="studio-preview-voiceover-prompt"
        >
          VO: {pkg.voiceoverPrompt}
        </p>
      ) : null}
      {pkg?.formatId === "youtube_short" && pkg.script ? (
        <p
          className="max-w-[94%] line-clamp-1 text-[9px] leading-snug text-white/40"
          data-testid="studio-preview-script"
        >
          Script: {pkg.script}
        </p>
      ) : null}
    </div>
  );
}
