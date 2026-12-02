"use client";

import type { RefObject } from "react";

import type { ResolvedPreviewMedia } from "./resolve-preview-media";

type PreviewFrameMediaProps = {
  media: ResolvedPreviewMedia;
  videoRef: RefObject<HTMLVideoElement | null>;
};

export function PreviewFrameMedia({
  media,
  videoRef,
}: PreviewFrameMediaProps) {
  const {
    showingComposed,
    showingVeo,
    showingStill,
    composedUrl,
    veoUrl,
    stillUrl,
    draftAvSynced,
  } = media;

  return (
    <>
      {showingComposed && composedUrl ? (
        <video
          src={composedUrl}
          poster={stillUrl ?? undefined}
          className="absolute inset-0 h-full w-full object-contain"
          playsInline
          controls
          data-testid="studio-preview-composed-video"
        />
      ) : null}

      {showingVeo && veoUrl ? (
        <video
          ref={draftAvSynced ? videoRef : undefined}
          src={veoUrl}
          poster={stillUrl ?? undefined}
          className="absolute inset-0 h-full w-full object-cover"
          autoPlay={!draftAvSynced}
          loop={!draftAvSynced}
          muted={draftAvSynced}
          playsInline
          /* Synced draft: no native chrome over OST — use voice-strip Play/Pause. */
          controls={!draftAvSynced}
          data-testid="studio-preview-scene-video"
          aria-label={
            draftAvSynced
              ? "Synced raw motion preview with scene voiceover"
              : "Looping raw motion preview"
          }
        />
      ) : null}

      {showingStill && stillUrl ? (
        // Durable /api/media URL from the production bundle (generated or imported).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={stillUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          data-testid="studio-preview-scene-image"
        />
      ) : null}
    </>
  );
}
