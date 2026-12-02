import type {
  ContentProductionBundle,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";
import { spokenLineForVideo } from "@/brain/content-studio/compose-effective-veo-prompt";
import {
  defaultVideoProviderConfig,
  uploadSceneVideo,
  uploadSceneVideoSource,
} from "@/brain/render";
import {
  getVideoEngine,
  parseVideoEngineId,
  resolveDefaultVideoEngineId,
  type VideoEngine,
} from "@/brain/render/video-engines";
import { createVeoEngine } from "@/brain/render/video-engines/veo/engine";
import { writeProvenanceSidecar } from "@/brain/render/video-engines/comfy-h3/provenance";
import { peekH3JobContext } from "@/brain/render/video-engines/comfy-h3/engine";
import { buildH3Provenance } from "@/brain/render/video-engines/comfy-h3/provenance";

import {
  carryLastSuccessfulAsset,
  snapshotLastSuccessfulAsset,
} from "../scene-video-last-good";
import { StalePackagePersistError } from "../persist-short-package";
import {
  renderStepLockKey,
  withRenderStepLock,
} from "../render-step-lock";
import {
  currentVideoSourceRevision,
  verifySceneContentRevision,
  type ContentRevisionStale,
} from "../scene-source-revision";
import type { SceneVideoState } from "../scene-video-state";
import {
  traceShortDurationResolve,
  traceShortRenderEnd,
  traceShortRenderStart,
} from "../short-pipeline-trace";

import { defaultFetchStill } from "./fetch-still";
import { persistSceneVideo } from "./persist-scene-video";
import { prepareSceneVideo } from "./prepare-scene-video";
import type {
  RenderSavedSceneVideoDeps,
  RenderSavedSceneVideoInput,
  RenderSavedSceneVideoResult,
} from "./types";

function resolveEngine(
  input: RenderSavedSceneVideoInput,
  deps: RenderSavedSceneVideoDeps
):
  | { ok: true; engine: VideoEngine }
  | { ok: false; result: RenderSavedSceneVideoResult } {
  if (deps.engine) return { ok: true, engine: deps.engine };
  const id =
    parseVideoEngineId(input.videoProvider) ?? resolveDefaultVideoEngineId();
  if (!id) {
    return {
      ok: false,
      result: {
        ok: false,
        status: 400,
        error:
          "videoProvider must be veo or runpod-comfy (or set MM_VIDEO_PROVIDER)",
        code: "short_video.invalid_provider",
      },
    };
  }
  if (input.videoProvider != null && !parseVideoEngineId(input.videoProvider)) {
    return {
      ok: false,
      result: {
        ok: false,
        status: 400,
        error: "videoProvider must be veo or runpod-comfy",
        code: "short_video.invalid_provider",
      },
    };
  }
  if (deps.generateVideo && id === "veo") {
    const injected = deps.generateVideo;
    const base = createVeoEngine();
    return {
      ok: true,
      engine: {
        ...base,
        async healthCheck() {
          return { ok: true, runtime: { engine: "veo" } };
        },
        async submit(submitInput) {
          const cfg = defaultVideoProviderConfig({
            ...(submitInput.voiceDurationSeconds != null &&
            submitInput.voiceDurationSeconds > 0
              ? { voiceDurationSeconds: submitInput.voiceDurationSeconds }
              : {}),
          });
          const media = await injected(
            {
              prompt: submitInput.prompt,
              imageBytes: submitInput.imageBytes,
              imageMimeType: submitInput.imageMimeType,
            },
            { ...cfg, video_provider: "veo" }
          );
          return { kind: "completed", media };
        },
      },
    };
  }
  return { ok: true, engine: getVideoEngine(id) };
}

/**
 * Generate image-to-video for one saved Short scene from durable still + motionPrompt.
 * Engine chosen by videoProvider override or MM_VIDEO_PROVIDER. No silent fallback.
 */
export async function renderYouTubeShortSavedSceneVideo(
  input: RenderSavedSceneVideoInput,
  deps: RenderSavedSceneVideoDeps = {}
): Promise<RenderSavedSceneVideoResult> {
  return withRenderStepLock(
    renderStepLockKey("video", input.atomId, input.sceneId),
    () => renderYouTubeShortSavedSceneVideoLocked(input, deps)
  );
}

async function failStaleVideo(args: {
  check: ContentRevisionStale;
  atomId: string;
  sceneId: string;
  sourceRevision: string;
  veoPrompt: string;
  sourceImageUrl: string;
  sourceImageRef: string | undefined;
  attempt: number;
  requestedAt: string;
  priorVideo: SceneVideoState | undefined;
  bundle: ContentProductionBundle;
  shortPkg: YouTubeShortFormatPackage;
}): Promise<RenderSavedSceneVideoResult> {
  let bundle = args.check.bundle ?? args.bundle;
  if (args.check.stillOurs) {
    const completedAt = new Date().toISOString();
    const stale: SceneVideoState = {
      status: "failed",
      ...carryLastSuccessfulAsset(args.priorVideo),
      promptUsed: args.veoPrompt,
      sourceImageUrl: args.sourceImageUrl,
      sourceImageRef: args.sourceImageRef,
      sourceRevision: args.sourceRevision,
      attempt: args.attempt,
      requestedAt: args.requestedAt,
      startedAt: args.requestedAt,
      completedAt,
      updatedAt: completedAt,
      latestAttempt: {
        status: "failed",
        startedAt: args.requestedAt,
        completedAt,
        errorCode: args.check.code,
        retryable: true,
      },
      error: {
        code: args.check.code,
        message: args.check.message,
        retryable: true,
      },
    };
    try {
      ({ bundle } = await persistSceneVideo(
        args.bundle,
        args.shortPkg,
        args.sceneId,
        stale
      ));
    } catch {
      /* best-effort */
    }
    return {
      ok: false,
      status: 409,
      error: args.check.message,
      code: args.check.code,
      bundle,
      video: stale,
    };
  }
  return {
    ok: false,
    status: 409,
    error: args.check.message,
    code: args.check.code,
    bundle,
  };
}

async function renderYouTubeShortSavedSceneVideoLocked(
  input: RenderSavedSceneVideoInput,
  deps: RenderSavedSceneVideoDeps
): Promise<RenderSavedSceneVideoResult> {
  const preparedOutcome = await prepareSceneVideo(input);
  if (!preparedOutcome.ok) return preparedOutcome.result;

  let { bundle, shortPkg } = preparedOutcome.prepared;
  const {
    atomId,
    sceneId,
    scene,
    veoPrompt,
    motionPrompt,
    sourceImageUrl,
    sourceImageRef,
    sourceRevision,
    attempt,
    priorVideo,
  } = preparedOutcome.prepared;
  const atomRevision = bundle.atomRevision;
  const startedMs = Date.now();

  const resolvedEngine = resolveEngine(input, deps);
  if (!resolvedEngine.ok) return resolvedEngine.result;
  const engine = resolvedEngine.engine;

  const health = await engine.healthCheck();
  if (!health.ok) {
    return {
      ok: false,
      status: health.retryable ? 503 : 422,
      error: health.message,
      code: health.code,
      bundle,
    };
  }

  const spokenLine = spokenLineForVideo(scene.narration ?? "");
  const voiceDurationSeconds = scene.voice?.durationSeconds;
  const durationTarget =
    voiceDurationSeconds != null && voiceDurationSeconds > 0
      ? voiceDurationSeconds
      : spokenLine
        ? 5
        : 0;
  const durationPlan = engine.normalizeDuration(durationTarget);
  const requestedDurationSeconds = durationPlan.requestedSeconds;
  traceShortRenderStart({
    atomId,
    atomRevision,
    sceneId,
    assetKind: "video",
    attempt,
    sourceRevision,
  });
  if (voiceDurationSeconds != null && voiceDurationSeconds > 0) {
    traceShortDurationResolve({
      sceneId,
      requestedSeconds: voiceDurationSeconds,
      supportedSeconds: requestedDurationSeconds,
      source: engine.id === "runpod-comfy" ? "h3" : "veo",
    });
  }

  const promptForEngine =
    engine.id === "runpod-comfy" ? motionPrompt : veoPrompt;
  const requestedAt = new Date().toISOString();
  const running: SceneVideoState = {
    status: "running",
    requestedAt,
    startedAt: requestedAt,
    attempt,
    updatedAt: requestedAt,
    provider: engine.id,
    promptUsed: promptForEngine,
    sourceImageUrl,
    sourceImageRef,
    sourceRevision,
    ...carryLastSuccessfulAsset(priorVideo),
    latestAttempt: {
      status: "running",
      startedAt: requestedAt,
    },
    ...(requestedDurationSeconds > 0 ? { requestedDurationSeconds } : {}),
  };
  try {
    ({ bundle, shortPkg } = await persistSceneVideo(
      bundle,
      shortPkg,
      sceneId,
      running
    ));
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
    throw err;
  }

  const runUpload = deps.uploadSceneVideo ?? uploadSceneVideo;
  const runFetch = deps.fetchStill ?? defaultFetchStill;

  try {
    const still = await runFetch(sourceImageUrl);
    const submitted = await engine.submit({
      prompt: promptForEngine,
      imageBytes: still.bytes,
      imageMimeType: still.mimeType,
      atomId,
      sceneId,
      sourceStillUrl: sourceImageUrl,
      ...(durationTarget > 0 ? { voiceDurationSeconds: durationTarget } : {}),
    });

    if (submitted.kind === "accepted") {
      const acceptedAt = new Date().toISOString();
      const accepted: SceneVideoState = {
        ...running,
        provider: engine.id,
        promptUsed: promptForEngine,
        updatedAt: acceptedAt,
        latestAttempt: {
          status: "running",
          startedAt: requestedAt,
          operationId: submitted.jobId,
        },
      };
      ({ bundle } = await persistSceneVideo(bundle, shortPkg, sceneId, accepted));
      return {
        ok: true,
        status: 202,
        atomId,
        sceneId,
        video: accepted,
        bundle,
        message: "Video generation started",
      };
    }

    const media = submitted.media;
    const completedAt = new Date().toISOString();

    const revisionCheck = verifySceneContentRevision({
      atomId,
      atomRevision,
      sceneId,
      expectedRevision: sourceRevision,
      computeCurrent: (s, pkg) => currentVideoSourceRevision(s, pkg),
      assetField: "video",
      codePrefix: "short_video",
    });
    if (!revisionCheck.ok) {
      traceShortRenderEnd({
        atomId,
        atomRevision,
        sceneId,
        assetKind: "video",
        outcome: "stale_revision",
        errorCode: revisionCheck.code,
        durationMs: Date.now() - startedMs,
      });
      return failStaleVideo({
        check: revisionCheck,
        atomId,
        sceneId,
        sourceRevision,
        veoPrompt,
        sourceImageUrl,
        sourceImageRef,
        attempt,
        requestedAt,
        priorVideo,
        bundle: revisionCheck.bundle ?? bundle,
        shortPkg,
      });
    }
    bundle = revisionCheck.bundle;
    shortPkg = revisionCheck.shortPkg;

    if (media.status === "stubbed" || media.status === "skipped") {
      const video: SceneVideoState = {
        status: media.status === "stubbed" ? "stubbed" : "idle",
        provider: media.provider,
        model: media.model,
        assetRef: media.asset_ref || undefined,
        promptUsed: media.prompt_used,
        resolution: media.resolution,
        sourceImageUrl,
        sourceImageRef,
        sourceRevision,
        attempt,
        requestedAt,
        startedAt: requestedAt,
        completedAt,
        updatedAt: completedAt,
        ...(requestedDurationSeconds > 0 ? { requestedDurationSeconds } : {}),
      };
      ({ bundle } = await persistSceneVideo(bundle, shortPkg, sceneId, video));
      traceShortRenderEnd({
        atomId,
        atomRevision,
        sceneId,
        assetKind: "video",
        outcome: "stubbed",
        durationMs: Date.now() - startedMs,
        provider: media.provider,
        modelId: media.model,
      });
      return {
        ok: true,
        status: 200,
        atomId,
        sceneId,
        video,
        bundle,
        message:
          media.status === "stubbed"
            ? "Video stubbed (set MM_VIDEO_RENDER=live and MM_VIDEO_PROVIDER=veo|runpod-comfy)"
            : "Video skipped — empty motion prompt",
      };
    }

    if (!media.bytes?.length) {
      throw new Error("Video provider returned no video bytes");
    }

    const storedVideo = await runUpload({
      atomId,
      sceneId,
      bytes: media.bytes,
      mimeType: media.mimeType || "video/mp4",
    });
    let sourceStorageFileId: string | undefined;
    if (media.sourceBytes?.length) {
      const source = await uploadSceneVideoSource({
        processed: storedVideo,
        bytes: media.sourceBytes,
        mimeType: media.mimeType || "video/mp4",
      });
      sourceStorageFileId = source.storageFileId;
    }
    if (engine.id === "runpod-comfy") {
      const jobId = running.latestAttempt?.operationId;
      const ctx = jobId ? peekH3JobContext(jobId) : undefined;
      if (ctx && jobId) {
        writeProvenanceSidecar(
          storedVideo,
          buildH3Provenance({
            runtime: ctx.runtime,
            duration: ctx.duration,
            promptUsed: ctx.prompt,
            imageBytes: still.bytes,
            sourceStillUrl: sourceImageUrl,
            jobId,
            submittedAt: ctx.submittedAt,
            completedAt,
            wallTimeMs: Date.now() - startedMs,
            outputPath: storedVideo.assetUrl,
          })
        );
      }
    }

    const video: SceneVideoState = {
      status: "succeeded",
      provider: media.provider,
      model: media.model,
      assetRef: storedVideo.assetRef,
      assetUrl: storedVideo.assetUrl,
      mimeType: storedVideo.mimeType,
      ...(requestedDurationSeconds > 0 ? { requestedDurationSeconds } : {}),
      ...(media.durationSeconds != null && media.durationSeconds > 0
        ? { durationSeconds: media.durationSeconds }
        : {}),
      resolution: media.resolution,
      promptUsed: media.prompt_used,
      sourceImageUrl,
      sourceImageRef,
      sourceRevision,
      storageProvider: storedVideo.storageProvider,
      storageFileId: storedVideo.storageFileId,
      ...(sourceStorageFileId ? { sourceStorageFileId } : {}),
      attempt,
      requestedAt,
      startedAt: requestedAt,
      completedAt,
      updatedAt: completedAt,
      latestAttempt: {
        status: "succeeded",
        startedAt: requestedAt,
        completedAt,
      },
    };
    video.lastSuccessfulAsset = snapshotLastSuccessfulAsset({
      video,
      motionPromptUsed: scene.motionPrompt,
    });
    ({ bundle } = await persistSceneVideo(bundle, shortPkg, sceneId, video));
    traceShortRenderEnd({
      atomId,
      atomRevision,
      sceneId,
      assetKind: "video",
      outcome: "succeeded",
      durationMs: Date.now() - startedMs,
      provider: media.provider,
      modelId: media.model,
    });
    return {
      ok: true,
      status: 200,
      atomId,
      sceneId,
      video,
      bundle,
      message: "Video generated",
    };
  } catch (err) {
    if (err instanceof StalePackagePersistError) {
      traceShortRenderEnd({
        atomId,
        atomRevision,
        sceneId,
        assetKind: "video",
        outcome: "stale_cas",
        errorCode: err.code,
        durationMs: Date.now() - startedMs,
      });
      return {
        ok: false,
        status: 409,
        error: err.message,
        code: err.code,
        bundle,
      };
    }
    const classified = engine.classifyError(err, {
      sourceRevision,
      priorEmptyAttempts: priorVideo?.latestAttempt?.emptyGenerationAttempts,
      priorEmptyRevision: priorVideo?.latestAttempt?.emptyGenerationRevision,
      priorAudioAttempts: priorVideo?.latestAttempt?.audioProcessingAttempts,
      priorAudioRevision: priorVideo?.latestAttempt?.audioProcessingRevision,
    });
    const completedAt = new Date().toISOString();
    const video: SceneVideoState = {
      status: "failed",
      ...carryLastSuccessfulAsset(priorVideo),
      provider: engine.id,
      promptUsed: promptForEngine,
      sourceImageUrl,
      sourceImageRef,
      sourceRevision,
      attempt,
      requestedAt,
      startedAt: requestedAt,
      completedAt,
      updatedAt: completedAt,
      latestAttempt: {
        status: "failed",
        startedAt: requestedAt,
        completedAt,
        providerReason: classified.providerReason,
        errorCode: classified.code,
        retryable: classified.retryable,
        ...(classified.emptyGenerationAttempts != null
          ? {
              emptyGenerationAttempts: classified.emptyGenerationAttempts,
              emptyGenerationRevision: sourceRevision,
            }
          : priorVideo?.latestAttempt?.emptyGenerationAttempts != null
            ? {
                emptyGenerationAttempts:
                  priorVideo.latestAttempt.emptyGenerationAttempts,
                emptyGenerationRevision:
                  priorVideo.latestAttempt.emptyGenerationRevision,
              }
            : {}),
        ...(classified.audioProcessingAttempts != null
          ? {
              audioProcessingAttempts: classified.audioProcessingAttempts,
              audioProcessingRevision: sourceRevision,
            }
          : priorVideo?.latestAttempt?.audioProcessingAttempts != null
            ? {
                audioProcessingAttempts:
                  priorVideo.latestAttempt.audioProcessingAttempts,
                audioProcessingRevision:
                  priorVideo.latestAttempt.audioProcessingRevision,
              }
            : {}),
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
      /* best-effort — including stale after clean-slate reset */
    }
    const durationMs = Date.now() - startedMs;
    console.error(
      `[render-scene-video] failed scene=${sceneId} status=${classified.status} code=${classified.code} ms=${durationMs} ${classified.message.slice(0, 240)}`
    );
    traceShortRenderEnd({
      atomId,
      atomRevision,
      sceneId,
      assetKind: "video",
      outcome: "failed",
      errorCode: classified.code,
      durationMs,
    });
    return {
      ok: false,
      status: classified.status,
      error: classified.message,
      code: classified.code,
      bundle,
      video,
    };
  }
}
