"use client";

import { useEffect, useRef, useState } from "react";
import { Video } from "lucide-react";

import { fetchDefaultVideoEngine } from "../../../hooks/use-atom-content-studio/studio-production-api";
import type { SceneAssetType, SceneEditFields } from "../../../hooks/use-atom-content-studio";
import type { AssetActionState } from "./asset-action-state";
import { StatusBadge } from "./status-badge";

type VideoEngineChoice = "veo" | "runpod-comfy";

const STILL_ACCEPT = "image/png,image/jpeg,video/mp4";

function isOperatorImportFile(file: File | undefined): file is File {
  return Boolean(
    file &&
      (file.type === "image/png" ||
        file.type === "image/jpeg" ||
        file.type === "video/mp4")
  );
}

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
  onImportSceneStill?: (file: File) => void | Promise<boolean>;
  onGenerateSceneVideo?: (
    provider?: VideoEngineChoice
  ) => void | Promise<boolean>;
  onClearSceneVideo?: () => void | Promise<boolean>;
  onAcceptSceneMotion?: (accepted: boolean) => void | Promise<boolean>;
  onStopGpu?: () => void | Promise<boolean>;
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
  onImportSceneStill,
  onGenerateSceneVideo,
  onClearSceneVideo,
  onAcceptSceneMotion,
  onStopGpu,
}: StillTypeSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dropActive, setDropActive] = useState(false);
  const [videoProvider, setVideoProvider] =
    useState<VideoEngineChoice>("runpod-comfy");

  useEffect(() => {
    void fetchDefaultVideoEngine().then(setVideoProvider);
  }, []);
  const {
    showMotionPrompt,
    durableDryRunOk,
    durableFailed,
    liveSucceeded,
    imageBusy,
    fullBusy,
    isOperatorImport,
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
    motionAccepted,
    canAcceptMotion,
  } = state;

  const importDisabled =
    !onImportSceneStill || fieldsReadOnly || dirty || imageBusy || fullBusy;
  const importDisabledReason = dirty
    ? "Save this scene before uploading."
    : imageBusy || fullBusy
      ? "Busy…"
      : !onImportSceneStill
        ? "Upload is available in Manual Short"
        : null;

  const takeFile = (file: File | undefined) => {
    if (!isOperatorImportFile(file) || importDisabled) return;
    void onImportSceneStill?.(file);
  };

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
            <div className="studio-asset-inline__head">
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
              <div
                className="studio-asset-type studio-asset-type--engines"
                role="group"
                aria-label="Motion engine"
                data-testid="studio-video-engine"
              >
                <button
                  type="button"
                  className="studio-asset-type__btn"
                  data-active={videoProvider === "runpod-comfy" ? "true" : "false"}
                  aria-pressed={videoProvider === "runpod-comfy"}
                  aria-label="H3"
                  title="H3"
                  disabled={fieldsReadOnly || videoBusy}
                  data-testid="studio-video-engine-h3"
                  onClick={() => {
                    setVideoProvider("runpod-comfy");
                  }}
                >
                  H3
                </button>
                <button
                  type="button"
                  className="studio-asset-type__btn"
                  data-active={videoProvider === "veo" ? "true" : "false"}
                  aria-pressed={videoProvider === "veo"}
                  aria-label="Veo"
                  title="Veo"
                  disabled={fieldsReadOnly || videoBusy}
                  data-testid="studio-video-engine-veo"
                  onClick={() => {
                    const wasH3 = videoProvider === "runpod-comfy";
                    setVideoProvider("veo");
                    if (wasH3 && !videoBusy) {
                      void onStopGpu?.();
                    }
                  }}
                >
                  Veo
                </button>
              </div>
            </div>
            <div className="studio-asset-inline__actions">
              <button
                type="button"
                className="studio-asset-btn studio-asset-btn--compact"
                disabled={videoDisabled}
                title={videoDisabledReason ?? undefined}
                data-testid="studio-generate-video"
                onClick={() => {
                  void onGenerateSceneVideo?.(videoProvider);
                }}
              >
                {videoLabel}
              </button>
              {onStopGpu ? (
                <button
                  type="button"
                  className="studio-asset-btn studio-asset-btn--ghost studio-asset-btn--compact"
                  disabled={videoBusy}
                  title="Stop the RunPod GPU. Refused while a clip is generating."
                  data-testid="studio-stop-gpu"
                  onClick={() => {
                    void onStopGpu();
                  }}
                >
                  Stop GPU
                </button>
              ) : null}
              {canAcceptMotion && onAcceptSceneMotion ? (
                <button
                  type="button"
                  className="studio-asset-btn studio-asset-btn--compact"
                  title="Keep this clip for the current image and motion prompt. Editing either one brings the warning back."
                  data-testid="studio-accept-motion"
                  onClick={() => {
                    void onAcceptSceneMotion(true);
                  }}
                >
                  Use this clip anyway
                </button>
              ) : null}
              {motionAccepted && onAcceptSceneMotion ? (
                <button
                  type="button"
                  className="studio-asset-btn studio-asset-btn--ghost studio-asset-btn--compact"
                  disabled={videoBusy}
                  title="Withdraw the acceptance and check this clip against the scene again"
                  data-testid="studio-clear-motion-acceptance"
                  onClick={() => {
                    void onAcceptSceneMotion(false);
                  }}
                >
                  Clear override
                </button>
              ) : null}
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
          </div>
          {videoProvider === "runpod-comfy" && !videoBusy ? (
            <p
              className="studio-asset-panel__hint"
              data-testid="studio-h3-pod-hint"
            >
              H3 needs the Pod running and the SSH tunnel open.
            </p>
          ) : null}
          {videoDisabled && videoDisabledReason ? (
            <p
              className="studio-asset-panel__hint"
              data-testid="studio-generate-video-blocked"
            >
              {videoDisabledReason}
            </p>
          ) : null}
          {canAcceptMotion ? (
            <p
              className="studio-asset-panel__hint"
              data-testid="studio-motion-provenance-hint"
            >
              This clip was made from a different image or motion prompt. Play
              it — if it still matches the scene, keep it with Use this clip
              anyway instead of spending another video generation.
            </p>
          ) : null}
          {motionAccepted ? (
            <p
              className="studio-asset-panel__hint"
              data-testid="studio-motion-accepted-hint"
            >
              You accepted this clip for the current image and motion prompt.
            </p>
          ) : null}
          {durableVideo?.status === "stubbed" ? (
            <p
              className="studio-asset-panel__hint"
              data-testid="studio-video-stub-hint"
            >
              Video stubbed — set MM_VIDEO_RENDER=live and MM_VIDEO_PROVIDER=veo or runpod-comfy
            </p>
          ) : null}
          {durableVideo?.error?.message ? (
            <p
              className="studio-asset-panel__hint"
              data-testid="studio-video-error"
            >
              {durableVideo.error.message}
            </p>
          ) : null}
        </>
      ) : null}

      <div
        className="studio-asset-inline"
        data-testid="studio-scene-image-card"
      >
        <StatusBadge tone={imageStatus.tone}>
          {isOperatorImport && liveSucceeded ? "Uploaded" : imageStatus.label}
        </StatusBadge>
        <button
          type="button"
          className="studio-asset-btn studio-asset-btn--compact"
          disabled={actionDisabled}
          title={actionDisabledReason ?? actionLabel}
          onClick={() => {
            if (isOperatorImport) {
              const ok = window.confirm(
                "This replaces your uploaded image with a generated still. Continue?"
              );
              if (!ok) return;
            }
            void onValidateImageRender?.();
          }}
          data-testid="studio-generate-image-shell"
        >
          {actionLabel}
        </button>
      </div>

      {onImportSceneStill ? (
        <div
          className="studio-still-import"
          data-active={dropActive ? "true" : "false"}
          data-testid="studio-import-still-drop"
          onDragEnter={(event) => {
            event.preventDefault();
            if (!importDisabled) setDropActive(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!importDisabled) setDropActive(true);
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node)) {
              return;
            }
            setDropActive(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDropActive(false);
            takeFile(event.dataTransfer.files[0]);
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={STILL_ACCEPT}
            className="sr-only"
            data-testid="studio-import-still"
            disabled={importDisabled}
            onChange={(event) => {
              takeFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <button
            type="button"
            className="studio-asset-btn studio-asset-btn--compact"
            disabled={importDisabled}
            title={
              importDisabledReason ??
              "Use my image or 9:16 clip — skip Generate Image and Retry Video"
            }
            data-testid="studio-import-still-button"
            onClick={() => {
              fileInputRef.current?.click();
            }}
          >
            {imageBusy && !fullBusy ? "Uploading…" : "Upload image or clip"}
          </button>
          <p className="studio-asset-panel__helper studio-asset-panel__helper--inline">
            PNG or JPEG still, or a vertical 9:16 MP4. A clip fills Still and
            Motion.
          </p>
        </div>
      ) : null}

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
