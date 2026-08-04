import type {
  ContentProductionBundle,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";
import {
  defaultVideoProviderConfig,
  generateVideo,
  uploadSceneVideoToImageKit,
} from "@/brain/render";

import { priorSucceededAssetFields } from "../in-flight-guard";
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

/**
 * Generate image-to-video for one saved Short scene from durable still + motionPrompt.
 * Live when MM_VIDEO_RENDER=live and MM_VIDEO_PROVIDER=veo; otherwise persists stubbed state.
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
      ...priorSucceededAssetFields(args.priorVideo),
      promptUsed: args.veoPrompt,
      sourceImageUrl: args.sourceImageUrl,
      sourceImageRef: args.sourceImageRef,
      sourceRevision: args.sourceRevision,
      attempt: args.attempt,
      requestedAt: args.requestedAt,
      startedAt: args.requestedAt,
      completedAt,
      updatedAt: completedAt,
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
    sourceImageUrl,
    sourceImageRef,
    sourceRevision,
    attempt,
    priorVideo,
  } = preparedOutcome.prepared;
  const atomRevision = bundle.atomRevision;
  const startedMs = Date.now();

  const voiceDurationSeconds = scene.voice?.durationSeconds;
  const providerConfig = defaultVideoProviderConfig({
    ...(voiceDurationSeconds != null && voiceDurationSeconds > 0
      ? { voiceDurationSeconds }
      : {}),
  });
  const requestedDurationSeconds = providerConfig.durationSeconds;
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
      source: "veo",
    });
  }

  const requestedAt = new Date().toISOString();
  const running: SceneVideoState = {
    status: "running",
    requestedAt,
    startedAt: requestedAt,
    attempt,
    updatedAt: requestedAt,
    promptUsed: veoPrompt,
    sourceImageUrl,
    sourceImageRef,
    sourceRevision,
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

  const runGenerate = deps.generateVideo ?? generateVideo;
  const runUpload = deps.uploadSceneVideo ?? uploadSceneVideoToImageKit;
  const runFetch = deps.fetchStill ?? defaultFetchStill;

  try {
    const still = await runFetch(sourceImageUrl);
    const media = await runGenerate(
      {
        prompt: veoPrompt,
        imageBytes: still.bytes,
        imageMimeType: still.mimeType,
      },
      providerConfig
    );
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
            ? "Video stubbed (set MM_VIDEO_RENDER=live and MM_VIDEO_PROVIDER=veo)"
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
      attempt,
      requestedAt,
      startedAt: requestedAt,
      completedAt,
      updatedAt: completedAt,
    };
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
    const message =
      err instanceof Error ? err.message.slice(0, 400) : "Video generation failed";
    const completedAt = new Date().toISOString();
    const video: SceneVideoState = {
      status: "failed",
      ...priorSucceededAssetFields(priorVideo),
      promptUsed: veoPrompt,
      sourceImageUrl,
      sourceImageRef,
      sourceRevision,
      attempt,
      requestedAt,
      startedAt: requestedAt,
      completedAt,
      updatedAt: completedAt,
      error: {
        code: "short_video.provider_failed",
        message,
        retryable: true,
      },
    };
    try {
      ({ bundle } = await persistSceneVideo(bundle, shortPkg, sceneId, video));
    } catch {
      /* best-effort — including stale after clean-slate reset */
    }
    traceShortRenderEnd({
      atomId,
      atomRevision,
      sceneId,
      assetKind: "video",
      outcome: "failed",
      errorCode: "short_video.provider_failed",
      durationMs: Date.now() - startedMs,
    });
    return {
      ok: false,
      status: 502,
      error: message,
      code: "short_video.provider_failed",
      bundle,
      video,
    };
  }
}
