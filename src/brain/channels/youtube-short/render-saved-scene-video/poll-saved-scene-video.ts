import { uploadSceneVideo } from "@/brain/render";
import {
  getVideoEngine,
  parseVideoEngineId,
  type ClassifiedFailure,
} from "@/brain/render/video-engines";
import { peekH3JobContext } from "@/brain/render/video-engines/comfy-h3/engine";
import {
  buildH3Provenance,
  writeProvenanceSidecar,
} from "@/brain/render/video-engines/comfy-h3/provenance";

import { StalePackagePersistError } from "../persist-short-package";
import {
  renderStepLockKey,
  withRenderStepLock,
} from "../render-step-lock";
import { resolveLockedShortScene } from "../resolve-locked-short-scene";
import {
  carryLastSuccessfulAsset,
  snapshotLastSuccessfulAsset,
} from "../scene-video-last-good";
import {
  currentVideoSourceRevision,
  verifySceneContentRevision,
} from "../scene-source-revision";
import type { SceneVideoState } from "../scene-video-state";
import { defaultFetchStill } from "./fetch-still";
import { persistSceneVideo } from "./persist-scene-video";
import type {
  RenderSavedSceneVideoDeps,
  RenderSavedSceneVideoInput,
  RenderSavedSceneVideoResult,
} from "./types";

/**
 * Poll one running scene-video job and finalize if the engine is done.
 */
export async function pollYouTubeShortSavedSceneVideo(
  input: RenderSavedSceneVideoInput,
  deps: RenderSavedSceneVideoDeps = {}
): Promise<RenderSavedSceneVideoResult> {
  return withRenderStepLock(
    renderStepLockKey("video", input.atomId, input.sceneId),
    () => pollYouTubeShortSavedSceneVideoLocked(input, deps)
  );
}

async function pollYouTubeShortSavedSceneVideoLocked(
  input: RenderSavedSceneVideoInput,
  deps: RenderSavedSceneVideoDeps
): Promise<RenderSavedSceneVideoResult> {
  const resolved = await resolveLockedShortScene({
    atomId: input.atomId,
    sceneId: input.sceneId,
    companyIdHint: input.companyIdHint,
    formatId: input.formatId,
    codePrefix: "short_video",
    featureLabel: "scene video",
    lockedAction: "polling video",
  });
  if (!resolved.ok) return resolved;

  let { bundle, shortPkg, scene } = resolved.resolved;
  const { atomId, sceneId } = resolved.resolved;
  const video = scene.video;

  if (!video || video.status !== "running") {
    return {
      ok: true,
      status: 200,
      atomId,
      sceneId,
      video: video ?? { status: "idle" },
      bundle,
      message: video ? `Video ${video.status}` : "No video job",
    };
  }

  const jobId = video.latestAttempt?.operationId?.trim();
  if (!jobId) {
    return {
      ok: true,
      status: 200,
      atomId,
      sceneId,
      video,
      bundle,
      message: "Video generation is running",
    };
  }

  const engineId =
    parseVideoEngineId(video.provider) ?? parseVideoEngineId(input.videoProvider);
  if (!engineId) {
    return {
      ok: false,
      status: 400,
      error: "Running job has no known video engine",
      code: "short_video.invalid_provider",
      bundle,
      video,
    };
  }
  const engine = deps.engine ?? getVideoEngine(engineId);

  let jobState;
  try {
    jobState = await engine.getStatus(jobId);
  } catch (err) {
    const classified = engine.classifyError(err, {
      sourceRevision: video.sourceRevision,
    });
    return persistFailed(bundle, shortPkg, sceneId, video, classified, atomId);
  }

  if (jobState.state === "pending" || jobState.state === "running") {
    return {
      ok: true,
      status: 200,
      atomId,
      sceneId,
      video,
      bundle,
      message: "Video generation is running",
    };
  }

  if (jobState.state === "unknown") {
    const classified = engine.classifyError(
      new Error("ComfyUI no longer knows this job. Retry to submit again."),
      { sourceRevision: video.sourceRevision }
    );
    return persistFailed(
      bundle,
      shortPkg,
      sceneId,
      video,
      { ...classified, retryable: true },
      atomId
    );
  }

  if (jobState.state === "failed") {
    const classified = engine.classifyError(jobState.error, {
      sourceRevision: video.sourceRevision,
    });
    return persistFailed(bundle, shortPkg, sceneId, video, classified, atomId);
  }

  try {
    const media = await engine.getResult(jobId);
    if (!media.bytes?.length) {
      throw new Error("Video provider returned no video bytes");
    }

    const revisionCheck = verifySceneContentRevision({
      atomId,
      atomRevision: bundle.atomRevision,
      sceneId,
      expectedRevision: video.sourceRevision ?? currentVideoSourceRevision(scene, shortPkg),
      computeCurrent: (s, pkg) => currentVideoSourceRevision(s, pkg),
      assetField: "video",
      codePrefix: "short_video",
    });
    if (!revisionCheck.ok) {
      return {
        ok: false,
        status: 409,
        error: revisionCheck.message,
        code: revisionCheck.code,
        bundle: revisionCheck.bundle ?? bundle,
      };
    }
    bundle = revisionCheck.bundle;
    shortPkg = revisionCheck.shortPkg;

    const runUpload = deps.uploadSceneVideo ?? uploadSceneVideo;
    const storedVideo = await runUpload({
      atomId,
      sceneId,
      bytes: media.bytes,
      mimeType: media.mimeType || "video/mp4",
    });

    const completedAt = new Date().toISOString();
    if (engine.id === "runpod-comfy") {
      const ctx = peekH3JobContext(jobId);
      if (ctx) {
        const stillUrl = video.sourceImageUrl ?? "";
        let imageBytes = Buffer.alloc(0);
        try {
          const still = await (deps.fetchStill ?? defaultFetchStill)(stillUrl);
          imageBytes = Buffer.from(still.bytes);
        } catch {
          /* hash optional on resume */
        }
        writeProvenanceSidecar(
          storedVideo,
          buildH3Provenance({
            runtime: ctx.runtime,
            duration: ctx.duration,
            promptUsed: ctx.prompt,
            imageBytes,
            sourceStillUrl: stillUrl,
            jobId,
            submittedAt: ctx.submittedAt,
            completedAt,
            wallTimeMs: Date.now() - Date.parse(ctx.submittedAt),
            outputPath: storedVideo.assetUrl,
          })
        );
      }
    }

    const next: SceneVideoState = {
      status: "succeeded",
      provider: media.provider,
      model: media.model,
      assetRef: storedVideo.assetRef,
      assetUrl: storedVideo.assetUrl,
      mimeType: storedVideo.mimeType,
      ...(video.requestedDurationSeconds != null
        ? { requestedDurationSeconds: video.requestedDurationSeconds }
        : {}),
      ...(media.durationSeconds != null && media.durationSeconds > 0
        ? { durationSeconds: media.durationSeconds }
        : {}),
      resolution: media.resolution,
      promptUsed: media.prompt_used || video.promptUsed,
      sourceImageUrl: video.sourceImageUrl,
      sourceImageRef: video.sourceImageRef,
      sourceRevision: video.sourceRevision,
      storageProvider: storedVideo.storageProvider,
      storageFileId: storedVideo.storageFileId,
      attempt: video.attempt,
      requestedAt: video.requestedAt,
      startedAt: video.startedAt,
      completedAt,
      updatedAt: completedAt,
      latestAttempt: {
        status: "succeeded",
        startedAt: video.startedAt,
        completedAt,
        operationId: jobId,
      },
      lastSuccessfulAsset: video.lastSuccessfulAsset,
    };
    next.lastSuccessfulAsset = snapshotLastSuccessfulAsset({
      video: next,
      motionPromptUsed: scene.motionPrompt,
    });
    ({ bundle } = await persistSceneVideo(bundle, shortPkg, sceneId, next));
    return {
      ok: true,
      status: 200,
      atomId,
      sceneId,
      video: next,
      bundle,
      message: "Video generated",
    };
  } catch (err) {
    if (err instanceof StalePackagePersistError) {
      return {
        ok: false,
        status: 409,
        error: err.message,
        code: err.code,
        bundle,
      };
    }
    const classified = engine.classifyError(err, {
      sourceRevision: video.sourceRevision,
    });
    return persistFailed(bundle, shortPkg, sceneId, video, classified, atomId);
  }
}

async function persistFailed(
  bundle: import("@/brain/content-studio/schemas/format-package").ContentProductionBundle,
  shortPkg: Parameters<typeof persistSceneVideo>[1],
  sceneId: string,
  prior: SceneVideoState,
  classified: ClassifiedFailure,
  _atomId: string
): Promise<RenderSavedSceneVideoResult> {
  const completedAt = new Date().toISOString();
  const video: SceneVideoState = {
    status: "failed",
    ...carryLastSuccessfulAsset(prior),
    provider: prior.provider,
    promptUsed: prior.promptUsed,
    sourceImageUrl: prior.sourceImageUrl,
    sourceImageRef: prior.sourceImageRef,
    sourceRevision: prior.sourceRevision,
    attempt: prior.attempt,
    requestedAt: prior.requestedAt,
    startedAt: prior.startedAt,
    completedAt,
    updatedAt: completedAt,
    latestAttempt: {
      status: "failed",
      startedAt: prior.startedAt,
      completedAt,
      operationId: prior.latestAttempt?.operationId,
      providerReason: classified.providerReason,
      errorCode: classified.code,
      retryable: classified.retryable,
    },
    error: {
      code: classified.code,
      message: classified.message,
      retryable: classified.retryable,
      providerReason: classified.providerReason,
    },
  };
  try {
    ({ bundle } = await persistSceneVideo(bundle, shortPkg, sceneId, video));
  } catch {
    /* best-effort */
  }
  return {
    ok: false,
    status: classified.status,
    error: classified.message,
    code: classified.code,
    bundle,
    video,
  };
}
