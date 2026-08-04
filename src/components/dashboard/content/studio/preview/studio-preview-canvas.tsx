"use client";

import { useEffect, useId, useState } from "react";

import type { ContentFormatPackage } from "@/brain/content-studio";
import { cn } from "@/lib/utils";

import type {
  SceneEditFields,
  StudioPromptMode,
} from "../../hooks/use-atom-content-studio";
import { SceneOnScreenOverlay } from "../preview-onscreen-overlay";
import { useSyncedDraftAv } from "../preview-synced-draft-av";

import { PreviewBandHeader } from "./preview-band-header";
import { PreviewEmptyState } from "./preview-empty-state";
import { PreviewFrameMedia } from "./preview-frame-media";
import { PreviewSyncControls } from "./preview-sync-controls";
import { PreviewZoomDialog } from "./preview-zoom-dialog";
import { resolveOverlayDurationSeconds } from "./resolve-overlay-duration";
import {
  resolveActivePreviewUrl,
  resolvePreviewMedia,
  type PreviewZoomMedia,
} from "./resolve-preview-media";

export type PreviewCanvasProps = {
  pkg: ContentFormatPackage | null;
  selectedSceneId: string | null;
  /** Manual draft for selected Short scene — live overlay only; Save persists. */
  sceneEdits?: SceneEditFields;
  promptMode?: StudioPromptMode;
};

/**
 * Thin orchestrator for the visual preview band.
 * Media priority, duration, chrome, and OST live in sibling modules.
 */
export function StudioPreviewCanvas({
  pkg,
  selectedSceneId,
  sceneEdits,
  promptMode,
}: PreviewCanvasProps) {
  const scene =
    pkg?.scenes.find((s) => s.id === selectedSceneId) ?? pkg?.scenes[0];
  const isShort = pkg?.formatId === "youtube_short";
  const targetOnScreenText =
    promptMode === "manual"
      ? (sceneEdits?.onScreenText ?? scene?.onScreenText ?? "")
      : (scene?.onScreenText ?? "");
  const targetNarration =
    promptMode === "manual"
      ? (sceneEdits?.narration ??
        (scene && "narration" in scene ? scene.narration : undefined) ??
        "")
      : scene && "narration" in scene
        ? scene.narration
        : undefined;
  const media = resolvePreviewMedia(
    scene
      ? {
          render: "render" in scene ? scene.render : undefined,
          video: "video" in scene ? scene.video : undefined,
          voice: "voice" in scene ? scene.voice : undefined,
          composedVideo:
            "composedVideo" in scene ? scene.composedVideo : undefined,
        }
      : null,
    {
      onScreenText: targetOnScreenText,
      narration: targetNarration,
    }
  );
  const {
    showingComposed,
    showingVeo,
    showingStill,
    hasFrameMedia,
    draftAvSynced,
    composedIsStale,
    composedIsOutdatedByContent,
    voiceUrl,
    voiceDurationSeconds,
    stillUrl,
    veoUrl,
  } = media;

  const { videoRef, audioRef, playBothFrom, pauseBoth } =
    useSyncedDraftAv(draftAvSynced);

  const overlayText = targetOnScreenText;
  const overlayTextTrimmed = overlayText.trim();
  const showDomOverlay = Boolean(overlayTextTrimmed) && !showingComposed;
  const overlayDurationSeconds = resolveOverlayDurationSeconds(
    scene && "durationSeconds" in scene
      ? {
          durationSeconds: scene.durationSeconds,
          voice:
            "voice" in scene
              ? { durationSeconds: scene.voice?.durationSeconds }
              : undefined,
        }
      : null
  );

  const headline =
    overlayTextTrimmed ||
    (pkg && "hook" in pkg
      ? pkg.hook
      : pkg && "openingHook" in pkg
        ? pkg.openingHook
        : "Visual preview");
  const packageDurationSeconds = pkg ? Math.round(pkg.durationSeconds) : 0;

  const [zoomMedia, setZoomMedia] = useState<PreviewZoomMedia | null>(null);
  /** Remount OST when Play from start — CSS animations are wall-clock from mount. */
  const [ostPlayKey, setOstPlayKey] = useState(0);
  const activePreviewUrl = resolveActivePreviewUrl(media);
  const zoomed = Boolean(
    zoomMedia &&
      activePreviewUrl &&
      zoomMedia.url === activePreviewUrl &&
      ((zoomMedia.kind === "still" && showingStill) ||
        (zoomMedia.kind === "video" && (showingVeo || showingComposed)))
  );
  const titleId = useId();

  useEffect(() => {
    if (!zoomed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setZoomMedia(null);
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [zoomed]);

  return (
    <div className="studio-preview-band" data-testid="studio-preview-canvas">
      <PreviewBandHeader
        media={media}
        aspectRatio={pkg?.aspectRatio}
        packageDurationSeconds={packageDurationSeconds}
        researchRequired={pkg?.status === "research_required"}
        canZoomStill={Boolean(showingStill && stillUrl)}
        canZoomVeo={Boolean(showingVeo && veoUrl)}
        onZoomStill={() => {
          if (stillUrl) setZoomMedia({ url: stillUrl, kind: "still" });
        }}
        onZoomVeo={() => {
          if (veoUrl) setZoomMedia({ url: veoUrl, kind: "video" });
        }}
      />

      {composedIsStale || composedIsOutdatedByContent ? (
        <p
          className="border-b border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[10px] text-amber-800 dark:text-amber-200"
          data-testid="studio-preview-composed-stale-banner"
        >
          Outdated — Recompose required. Preview shows current still/motion with
          updated on-screen text; the previous MP4 is not treated as final.
        </p>
      ) : null}

      <div className="studio-preview-stage">
        <div
          className={cn(
            "studio-preview-frame",
            isShort
              ? "studio-preview-frame--short"
              : "studio-preview-frame--video"
          )}
          data-testid="studio-preview-frame"
          data-media={
            showingComposed
              ? "composed"
              : showingVeo
                ? "veo"
                : showingStill
                  ? "still"
                  : "empty"
          }
        >
          <PreviewFrameMedia media={media} videoRef={videoRef} />

          {showDomOverlay ? (
            <SceneOnScreenOverlay
              key={`ost-${ostPlayKey}-${overlayDurationSeconds}`}
              onScreenText={overlayText}
              sceneOrder={scene?.order ?? 0}
              showBadges={false}
              durationSeconds={overlayDurationSeconds}
            />
          ) : null}

          {!hasFrameMedia && !showDomOverlay ? (
            <PreviewEmptyState
              pkg={pkg}
              isShort={Boolean(isShort)}
              headline={headline}
              narration={scene?.narration}
              visualPrompt={scene?.visualPrompt}
              assetType={
                isShort && scene && "assetType" in scene
                  ? scene.assetType
                  : null
              }
            />
          ) : null}
        </div>
      </div>

      {isShort && voiceUrl && !showingComposed ? (
        <div
          className="border-t border-border/50 px-2.5 py-2"
          data-testid="studio-preview-voice-player"
        >
          {draftAvSynced ? (
            <PreviewSyncControls
              onPlayFromStart={() => {
                setOstPlayKey((k) => k + 1);
                void playBothFrom(0);
              }}
              onPause={() => {
                void pauseBoth();
              }}
            />
          ) : null}
          <p className="mb-1 text-[10px] font-medium uppercase tracking-[0.12em] text-text-muted">
            Scene voiceover
            {voiceDurationSeconds == null
              ? " · duration Unverified"
              : ` · ${voiceDurationSeconds.toFixed(2)}s`}
            {draftAvSynced
              ? " · voice master clock · motion holds last frame"
              : ""}
          </p>
          <audio
            ref={draftAvSynced ? audioRef : undefined}
            controls
            src={voiceUrl}
            className="w-full"
            data-testid="studio-preview-voice-audio"
          />
        </div>
      ) : null}

      {zoomed && zoomMedia ? (
        <PreviewZoomDialog
          titleId={titleId}
          isShort={Boolean(isShort)}
          zoomMedia={zoomMedia}
          overlayText={overlayText}
          sceneOrder={scene?.order ?? 0}
          durationSeconds={overlayDurationSeconds}
          onClose={() => setZoomMedia(null)}
        />
      ) : null}
    </div>
  );
}
