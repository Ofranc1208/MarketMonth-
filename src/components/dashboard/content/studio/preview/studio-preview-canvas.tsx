"use client";

import { useEffect, useId, useState } from "react";

import {
  effectiveOnScreenText,
  type ContentFormatPackage,
  type OstHeadline,
} from "@/brain/content-studio";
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
  onImportSceneStill?: (file: File) => void | Promise<boolean>;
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
  onImportSceneStill,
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
  const targetOstAppearAfter =
    promptMode === "manual"
      ? (sceneEdits?.ostAppearAfterSeconds ??
        (scene && "ostAppearAfterSeconds" in scene
          ? scene.ostAppearAfterSeconds
          : undefined) ??
        null)
      : scene && "ostAppearAfterSeconds" in scene
        ? (scene.ostAppearAfterSeconds ?? null)
        : null;
  const targetOstHideAt =
    promptMode === "manual"
      ? (sceneEdits?.ostHideAtSeconds ??
        (scene && "ostHideAtSeconds" in scene
          ? scene.ostHideAtSeconds
          : undefined) ??
        null)
      : scene && "ostHideAtSeconds" in scene
        ? (scene.ostHideAtSeconds ?? null)
        : null;
  const targetOstTitleColor =
    promptMode === "manual"
      ? (sceneEdits?.ostTitleColor ??
        (scene && "ostTitleColor" in scene
          ? scene.ostTitleColor
          : undefined) ??
        "sage")
      : scene && "ostTitleColor" in scene
        ? (scene.ostTitleColor ?? "sage")
        : "sage";
  const targetOstTitleColorHex =
    promptMode === "manual"
      ? (sceneEdits?.ostTitleColorHex ??
        (scene && "ostTitleColorHex" in scene
          ? scene.ostTitleColorHex
          : undefined) ??
        null)
      : scene && "ostTitleColorHex" in scene
        ? (scene.ostTitleColorHex ?? null)
        : null;
  const targetOstHeadlines =
    promptMode === "manual"
      ? (sceneEdits?.ostHeadlines ??
        (scene && "ostHeadlines" in scene
          ? scene.ostHeadlines
          : undefined) ??
        null)
      : scene && "ostHeadlines" in scene
        ? (scene.ostHeadlines ?? null)
        : null;
  const media = resolvePreviewMedia(
        scene
          ? {
              render: "render" in scene ? scene.render : undefined,
              motionPrompt:
                "motionPrompt" in scene ? scene.motionPrompt : undefined,
              video: "video" in scene ? scene.video : undefined,
              voice: "voice" in scene ? scene.voice : undefined,
              composedVideo:
                "composedVideo" in scene ? scene.composedVideo : undefined,
            }
          : null,
    {
      onScreenText: targetOnScreenText,
      narration: targetNarration,
      ostAppearAfterSeconds: targetOstAppearAfter,
      ostHideAtSeconds: targetOstHideAt,
      ostTitleColor: targetOstTitleColor,
      ostTitleColorHex: targetOstTitleColorHex,
      ostHeadlines: targetOstHeadlines,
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

  const overlayText = effectiveOnScreenText({
    ostHeadlines: targetOstHeadlines,
    onScreenText: targetOnScreenText,
  });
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
  /** Preview-only: keep titles visible while editing. Play from start turns this off. */
  const [ostHoldTitles, setOstHoldTitles] = useState(true);
  const activePreviewUrl = resolveActivePreviewUrl(media);
  const zoomed = Boolean(
    zoomMedia &&
      activePreviewUrl &&
      zoomMedia.url === activePreviewUrl &&
      ((zoomMedia.kind === "still" && showingStill) ||
        (zoomMedia.kind === "video" && (showingVeo || showingComposed)))
  );
  const titleId = useId();
  const [importDropActive, setImportDropActive] = useState(false);
  const canImportStill =
    Boolean(isShort) && promptMode === "manual" && Boolean(onImportSceneStill);

  useEffect(() => {
    setOstHoldTitles(true);
  }, [overlayText]);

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
          onDragEnter={(event) => {
            if (!canImportStill) return;
            event.preventDefault();
            setImportDropActive(true);
          }}
          onDragOver={(event) => {
            if (!canImportStill) return;
            event.preventDefault();
            setImportDropActive(true);
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node)) {
              return;
            }
            setImportDropActive(false);
          }}
          onDrop={(event) => {
            if (!canImportStill) return;
            event.preventDefault();
            setImportDropActive(false);
            const file = event.dataTransfer.files[0];
            if (
              file &&
              (file.type === "image/png" ||
                file.type === "image/jpeg" ||
                file.type === "video/mp4")
            ) {
              void onImportSceneStill?.(file);
            }
          }}
        >
          <PreviewFrameMedia media={media} videoRef={videoRef} />

          {showDomOverlay ? (
            <SceneOnScreenOverlay
              key={`ost-${ostPlayKey}-${ostHoldTitles ? "hold" : "play"}`}
              onScreenText={overlayText}
              sceneOrder={scene?.order ?? 0}
              showBadges={false}
              durationSeconds={overlayDurationSeconds}
              ostAppearAfterSeconds={targetOstAppearAfter}
              ostHideAtSeconds={targetOstHideAt}
              ostTitleColor={targetOstTitleColor}
              ostTitleColorHex={targetOstTitleColorHex}
              ostHeadlines={targetOstHeadlines as OstHeadline[] | null}
              hold={ostHoldTitles}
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
              canImportStill={canImportStill}
            />
          ) : null}

          {canImportStill ? (
            <div
              className="studio-preview-import-overlay"
              data-active={importDropActive ? "true" : "false"}
              data-testid="studio-preview-import-drop"
            >
              {importDropActive || !hasFrameMedia ? (
                <p className="studio-preview-import-overlay__hint">
                  Drop PNG or JPEG to use my image
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {isShort && !showingComposed && (showDomOverlay || voiceUrl) ? (
        <div
          className="border-t border-border/50 px-2.5 py-2"
          data-testid="studio-preview-voice-player"
        >
          <PreviewSyncControls
            holdTitles={ostHoldTitles}
            onHoldTitlesChange={setOstHoldTitles}
            onPlayFromStart={() => {
              setOstHoldTitles(false);
              setOstPlayKey((k) => k + 1);
              void playBothFrom(0);
            }}
            onPause={() => {
              setOstHoldTitles(true);
              void pauseBoth();
            }}
          />
          {voiceUrl ? (
            <>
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
            </>
          ) : null}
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
          ostAppearAfterSeconds={targetOstAppearAfter}
          ostHideAtSeconds={targetOstHideAt}
          ostTitleColor={targetOstTitleColor}
          ostTitleColorHex={targetOstTitleColorHex}
          ostHeadlines={targetOstHeadlines}
          hold={ostHoldTitles}
          muted={showingVeo && draftAvSynced}
          onClose={() => setZoomMedia(null)}
        />
      ) : null}
    </div>
  );
}
