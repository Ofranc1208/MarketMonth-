"use client";

import { Video } from "lucide-react";

import type { SceneAssetType, SceneEditFields } from "../../../hooks/use-atom-content-studio";
import type { AssetActionState } from "./asset-action-state";
import { StatusBadge } from "./status-badge";

export type StillTypeSectionProps = {
  sceneEdits: SceneEditFields;
  fieldsReadOnly: boolean;
  dirty: boolean;
  renderError: string | null;
  renderMessage: string | null;
  state: AssetActionState;
  onSceneAssetTypeChange: (v: SceneAssetType) => void;
  onSceneMotionPromptChange: (v: string) => void;
  onValidateImageRender?: () => void | Promise<boolean>;
  onGenerateSceneVideo?: () => void | Promise<boolean>;
  onClearSceneVideo?: () => void | Promise<boolean>;
};

export function StillTypeSection({
  sceneEdits,
  fieldsReadOnly,
  dirty,
  renderError,
  renderMessage,
  state,
  onSceneAssetTypeChange,
  onValidateImageRender,
  onGenerateSceneVideo,
  onClearSceneVideo,
}: StillTypeSectionProps) {
  const {
    showMotionPrompt,
    durableDryRunOk,
    durableFailed,
    liveSucceeded,
    imageBusy,
    fullBusy,
    actionDisabled,
    actionDisabledReason,
    actionLabel,
    imageStatus,
    durableRender,
    videoStale,
    videoSucceeded,
    videoDisabled,
    videoDisabledReason,
    videoLabel,
    videoStatus,
    hasVideoClip,
    videoBusy,
    durableVideo,
  } = state;

  return (
    <div
      className="studio-asset-panel__section"
      data-testid="studio-scene-asset-type"
    >
      <div className="studio-asset-panel__row-label">
        <p className="studio-asset-panel__section-label">Scene Visual</p>
        <p className="studio-asset-panel__helper studio-asset-panel__helper--inline">
          Visual treatment for this scene
        </p>
      </div>
      <div
        className="studio-asset-type"
        role="group"
        aria-label="Scene visual"
      >
        <button
          type="button"
          className="studio-asset-type__btn"
          data-active={sceneEdits.assetType === "image" ? "true" : "false"}
          aria-pressed={sceneEdits.assetType === "image"}
          disabled={fieldsReadOnly}
          onClick={() => onSceneAssetTypeChange("image")}
          data-testid="studio-scene-asset-image"
        >
          Still image
        </button>
        <button
          type="button"
          className="studio-asset-type__btn"
          data-active={sceneEdits.assetType === "video" ? "true" : "false"}
          aria-pressed={sceneEdits.assetType === "video"}
          disabled={fieldsReadOnly}
          onClick={() => onSceneAssetTypeChange("video")}
          data-testid="studio-scene-asset-video"
        >
          Motion video
        </button>
      </div>
      <p
        className="studio-asset-panel__hint"
        data-testid="studio-asset-type-mode-hint"
      >
        {sceneEdits.assetType === "image"
          ? "Still image: one image + voice → final MP4. No motion video."
          : "Motion video: animates the current scene image, then adds voice + on-screen text."}
      </p>

      {showMotionPrompt ? (
        <>
          <div
            className="studio-asset-inline studio-asset-inline--veo"
            data-testid="studio-source-video-block"
          >
            <span className="studio-asset-inline__label">
              <Video className="h-3 w-3" aria-hidden />
              Motion clip
            </span>
            <StatusBadge
              tone={videoStatus.tone}
              testId={
                videoSucceeded
                  ? "studio-video-ready-badge"
                  : videoStale
                    ? "studio-video-stale-badge"
                    : "studio-video-status-badge"
              }
            >
              {videoStatus.label}
            </StatusBadge>
            <button
              type="button"
              className="studio-asset-btn studio-asset-btn--compact"
              disabled={videoDisabled}
              title={videoDisabledReason ?? undefined}
              data-testid="studio-generate-video"
              onClick={() => {
                void onGenerateSceneVideo?.();
              }}
            >
              {videoLabel}
            </button>
            {hasVideoClip && onClearSceneVideo ? (
              <button
                type="button"
                className="studio-asset-btn studio-asset-btn--ghost studio-asset-btn--compact"
                disabled={videoBusy}
                title="Remove the current scene video from the package"
                data-testid="studio-clear-video"
                onClick={() => {
                  void onClearSceneVideo();
                }}
              >
                Clear
              </button>
            ) : null}
          </div>
          {durableVideo?.status === "stubbed" ? (
            <p
              className="studio-asset-panel__hint"
              data-testid="studio-video-stub-hint"
            >
              Video stubbed — set MM_VIDEO_RENDER=live and MM_VIDEO_PROVIDER=veo
            </p>
          ) : null}
        </>
      ) : null}

      <div
        className="studio-asset-inline"
        data-testid="studio-scene-image-card"
      >
        <StatusBadge tone={imageStatus.tone}>{imageStatus.label}</StatusBadge>
        <button
          type="button"
          className="studio-asset-btn studio-asset-btn--compact"
          disabled={actionDisabled}
          title={actionDisabledReason ?? actionLabel}
          onClick={() => {
            void onValidateImageRender?.();
          }}
          data-testid="studio-generate-image-shell"
        >
          {actionLabel}
        </button>
      </div>

      {dirty ? (
        <p
          className="studio-asset-panel__hint"
          data-testid="studio-render-save-hint"
        >
          Save this scene before generating its image.
        </p>
      ) : null}
      {imageBusy && !fullBusy ? (
        <p
          className="studio-asset-panel__hint"
          data-testid="studio-render-loading"
        >
          Generating image…
        </p>
      ) : null}
      {renderError ? (
        <p
          className="studio-asset-panel__error studio-asset-panel__error--clamp"
          data-testid="studio-render-error"
          title={renderError}
        >
          {renderError}
        </p>
      ) : null}
      {renderMessage || durableDryRunOk ? (
        <p
          className="studio-asset-panel__hint"
          data-testid="studio-render-success"
        >
          {renderMessage ??
            (liveSucceeded
              ? "Image generated"
              : "Renderer path verified — no image generated")}
        </p>
      ) : null}
      {!renderError && durableFailed && durableRender?.error ? (
        <p
          className="studio-asset-panel__error studio-asset-panel__error--clamp"
          data-testid="studio-render-durable-error"
          title={durableRender.error.message}
        >
          {durableRender.error.message}
        </p>
      ) : null}
    </div>
  );
}
