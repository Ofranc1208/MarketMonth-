"use client";

import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

import type { OstHeadline } from "@/brain/content-studio";

import { SceneOnScreenOverlay } from "../preview-onscreen-overlay";

import type { PreviewZoomMedia } from "./resolve-preview-media";

type PreviewZoomDialogProps = {
  titleId: string;
  isShort: boolean;
  zoomMedia: PreviewZoomMedia;
  overlayText: string;
  sceneOrder: number;
  durationSeconds: number;
  ostAppearAfterSeconds?: number | null;
  ostHideAtSeconds?: number | null;
  ostTitleColor?: string | null;
  ostTitleColorHex?: string | null;
  ostHeadlines?: readonly OstHeadline[] | null;
  hold?: boolean;
  muted?: boolean;
  onClose: () => void;
};

export function PreviewZoomDialog({
  titleId,
  isShort,
  zoomMedia,
  overlayText,
  sceneOrder,
  durationSeconds,
  ostAppearAfterSeconds,
  ostHideAtSeconds,
  ostTitleColor,
  ostTitleColorHex,
  ostHeadlines,
  hold,
  muted = false,
  onClose,
}: PreviewZoomDialogProps) {
  const overlayTextTrimmed = overlayText.trim();

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="studio-preview-zoom-dialog"
      onClick={onClose}
    >
      <p id={titleId} className="sr-only">
        Zoomed scene preview
      </p>
      <button
        type="button"
        className="absolute top-3 right-3 rounded-md bg-white/10 p-2 text-white transition-colors hover:bg-white/20"
        aria-label="Close zoomed preview"
        data-testid="studio-preview-zoom-close"
        onClick={onClose}
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
      <div
        className={cn(
          "relative max-h-full max-w-full overflow-hidden shadow-2xl",
          isShort ? "aspect-[9/16]" : "aspect-video"
        )}
        onClick={(event) => event.stopPropagation()}
      >
        {zoomMedia.kind === "video" ? (
          <video
            src={zoomMedia.url}
            className="h-full w-full object-contain bg-black"
            controls
            playsInline
            autoPlay
            muted={muted}
            data-testid="studio-preview-zoom-video"
          />
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={zoomMedia.url}
              alt=""
              className="h-full w-full object-contain"
              data-testid="studio-preview-zoom-image"
            />
            {overlayTextTrimmed ? (
              <SceneOnScreenOverlay
                onScreenText={overlayText}
                sceneOrder={sceneOrder}
                showBadges={false}
                durationSeconds={durationSeconds}
                ostAppearAfterSeconds={ostAppearAfterSeconds}
                ostHideAtSeconds={ostHideAtSeconds}
                ostTitleColor={ostTitleColor}
                ostTitleColorHex={ostTitleColorHex}
                ostHeadlines={ostHeadlines}
                hold={hold}
              />
            ) : null}
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
