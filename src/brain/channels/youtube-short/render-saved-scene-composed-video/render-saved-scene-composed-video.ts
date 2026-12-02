import type {
  ContentProductionBundle,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";
import {
  OST_LAYOUT_VERSION,
  resolveOstAnimationPreset,
  type OstHeadline,
} from "@/brain/content-studio/on-screen-text-layout-metrics";
import {
  composeSceneVideo,
  runMediaPreflight,
  uploadSceneComposedVideo,
} from "@/brain/render";

import { priorSucceededAssetFields } from "../in-flight-guard";
import { StalePackagePersistError } from "../persist-short-package";
import {
  renderStepLockKey,
  withRenderStepLock,
} from "../render-step-lock";
import {
  ostCuePersistFields,
  type SceneComposedVideoState,
} from "../scene-composed-video-state";
import {
  currentComposeSourceRevision,
  verifySceneContentRevision,
  type ContentRevisionStale,
} from "../scene-source-revision";
import {
  traceShortRenderEnd,
  traceShortRenderStart,
} from "../short-pipeline-trace";

import { persistComposedVideo } from "./persist-composed-video";
import { prepareComposedVideo } from "./prepare-composed-video";
import type {
  RenderSavedSceneComposedVideoDeps,
  RenderSavedSceneComposedVideoInput,
  RenderSavedSceneComposedVideoResult,
} from "./types";

/**
 * Compose one saved Short scene into a durable 9:16 MP4
 * (still or Veo motion + static title + Gemini voice).
 * Persists composedVideo only — does not mutate scene.video.
 */
export async function renderYouTubeShortSavedSceneComposedVideo(
  input: RenderSavedSceneComposedVideoInput,
  deps: RenderSavedSceneComposedVideoDeps = {}
): Promise<RenderSavedSceneComposedVideoResult> {
  return withRenderStepLock(
    renderStepLockKey("compose", input.atomId, input.sceneId),
    () => renderYouTubeShortSavedSceneComposedVideoLocked(input, deps)
  );
}

async function failStaleCompose(args: {
  check: ContentRevisionStale;
  atomId: string;
  sceneId: string;
  sourceRevision: string;
  imageUrl: string;
  sourceVisualUrl: string;
  voiceUrl: string;
  scriptUsed: string;
  onScreenText: string;
  ostAppearAfterSeconds: number | null;
  ostHideAtSeconds: number | null;
  ostTitleColor: string;
  ostTitleColorHex: string | null;
  ostHeadlines?: OstHeadline[] | null;
  attempt: number;
  requestedAt: string;
  priorComposed: SceneComposedVideoState | undefined;
  bundle: ContentProductionBundle;
  shortPkg: YouTubeShortFormatPackage;
}): Promise<RenderSavedSceneComposedVideoResult> {
  let bundle = args.check.bundle ?? args.bundle;
  if (args.check.stillOurs) {
    const completedAt = new Date().toISOString();
    const stale: SceneComposedVideoState = {
      status: "failed",
      ...priorSucceededAssetFields(args.priorComposed),
      sourceImageUrl: args.imageUrl,
      sourceVisualUrl: args.sourceVisualUrl,
      sourceVoiceUrl: args.voiceUrl,
      voiceScriptUsed: args.scriptUsed,
      onScreenTextUsed: args.onScreenText,
      ...ostCuePersistFields({
        ostAppearAfterSeconds: args.ostAppearAfterSeconds,
        ostHideAtSeconds: args.ostHideAtSeconds,
        ostTitleColor: args.ostTitleColor,
        ostTitleColorHex: args.ostTitleColorHex,
        ostHeadlines: args.ostHeadlines,
      }),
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
      ({ bundle } = await persistComposedVideo(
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
      composedVideo: stale,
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

async function renderYouTubeShortSavedSceneComposedVideoLocked(
  input: RenderSavedSceneComposedVideoInput,
  deps: RenderSavedSceneComposedVideoDeps
): Promise<RenderSavedSceneComposedVideoResult> {
  const preparedOutcome = await prepareComposedVideo(input);
  if (!preparedOutcome.ok) return preparedOutcome.result;

  let { bundle, shortPkg } = preparedOutcome.prepared;
  const {
    atomId,
    sceneId,
    stillUrl: imageUrl,
    visual,
    voiceUrl,
    scriptUsed,
    onScreenText,
    ostAppearAfterSeconds,
    ostHideAtSeconds,
    ostTitleColor,
    ostTitleColorHex,
    ostHeadlines,
    sourceRevision,
    composeRequest,
    attempt,
    priorComposed,
  } = preparedOutcome.prepared;
  const sourceVisualUrl = visual.url;
  const atomRevision = bundle.atomRevision;
  const startedMs = Date.now();
  traceShortRenderStart({
    atomId,
    atomRevision,
    sceneId,
    assetKind: "compose",
    attempt,
    sourceRevision,
  });

  const requestedAt = new Date().toISOString();
  const running: SceneComposedVideoState = {
    status: "running",
    requestedAt,
    startedAt: requestedAt,
    attempt,
    updatedAt: requestedAt,
    sourceImageUrl: imageUrl,
    sourceVisualUrl,
    sourceVoiceUrl: voiceUrl,
    voiceScriptUsed: scriptUsed,
    onScreenTextUsed: onScreenText,
    ...ostCuePersistFields({
      ostAppearAfterSeconds,
      ostHideAtSeconds,
      ostTitleColor,
      ostTitleColorHex,
      ostHeadlines,
    }),
    ostLayoutVersion: OST_LAYOUT_VERSION,
    ostAnimationPreset: resolveOstAnimationPreset(),
    sourceRevision,
  };
  try {
    ({ bundle, shortPkg } = await persistComposedVideo(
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

  const runCompose = deps.composeSceneVideo ?? composeSceneVideo;
  const runUpload =
    deps.uploadComposedVideo ?? uploadSceneComposedVideo;
  const runPreflight = deps.runMediaPreflight ?? runMediaPreflight;

  try {
    const media = await runCompose(composeRequest);
    const completedAt = new Date().toISOString();

    const revisionCheck = verifySceneContentRevision({
      atomId,
      atomRevision,
      sceneId,
      expectedRevision: sourceRevision,
      computeCurrent: (scene) => currentComposeSourceRevision(scene),
      assetField: "composedVideo",
      codePrefix: "short_compose",
    });
    if (!revisionCheck.ok) {
      traceShortRenderEnd({
        atomId,
        atomRevision,
        sceneId,
        assetKind: "compose",
        outcome: "stale_revision",
        errorCode: revisionCheck.code,
        durationMs: Date.now() - startedMs,
      });
      return failStaleCompose({
        check: revisionCheck,
        atomId,
        sceneId,
        sourceRevision,
        imageUrl,
        sourceVisualUrl,
        voiceUrl,
        scriptUsed,
        onScreenText,
        ostAppearAfterSeconds,
        ostHideAtSeconds,
        ostTitleColor,
        ostTitleColorHex,
        attempt,
        requestedAt,
        priorComposed,
        bundle: revisionCheck.bundle ?? bundle,
        shortPkg,
      });
    }
    bundle = revisionCheck.bundle;
    shortPkg = revisionCheck.shortPkg;

    if (media.status === "stubbed") {
      const composedVideo: SceneComposedVideoState = {
        status: "stubbed",
        provider: media.provider,
        compositor: media.compositor,
        assetRef: media.asset_ref,
        width: media.width,
        height: media.height,
        durationSeconds: media.durationSeconds,
        sourceImageUrl: imageUrl,
        sourceVisualUrl,
        sourceVoiceUrl: voiceUrl,
        voiceScriptUsed: scriptUsed,
        onScreenTextUsed: onScreenText,
        ...ostCuePersistFields({
          ostAppearAfterSeconds,
          ostHideAtSeconds,
          ostTitleColor,
          ostTitleColorHex,
          ostHeadlines,
        }),
        ostLayoutVersion: OST_LAYOUT_VERSION,
        ostAnimationPreset: resolveOstAnimationPreset(),
        sourceRevision,
        attempt,
        requestedAt,
        startedAt: requestedAt,
        completedAt,
        updatedAt: completedAt,
      };
      ({ bundle } = await persistComposedVideo(
        bundle,
        shortPkg,
        sceneId,
        composedVideo
      ));
      return {
        ok: true,
        status: 200,
        atomId,
        sceneId,
        composedVideo,
        bundle,
        message:
          "Scene MP4 stubbed (set MM_SCENE_COMPOSE_RENDER=live and MM_SCENE_COMPOSITOR=ffmpeg)",
      };
    }

    if (!media.bytes?.length) {
      throw new Error("Composer returned no video bytes");
    }

    const preflight = await runPreflight({
      source: { bytes: media.bytes, hintName: "scene-composed.mp4" },
      expectAudio: true,
      expectWidth: media.width || 1080,
      expectHeight: media.height || 1920,
      checkUrlReachable: false,
    });
    if (!preflight.ok) {
      throw new Error(`Compose validation failed: ${preflight.error}`);
    }

    const storedVideo = await runUpload({
      atomId,
      sceneId,
      bytes: media.bytes,
      mimeType: media.mimeType || "video/mp4",
    });

    const composedVideo: SceneComposedVideoState = {
      status: "succeeded",
      provider: media.provider,
      compositor: media.compositor,
      assetRef: storedVideo.assetRef,
      assetUrl: storedVideo.assetUrl,
      mimeType: storedVideo.mimeType,
      width: preflight.width,
      height: preflight.height,
      durationSeconds: preflight.durationSeconds,
      sourceImageUrl: imageUrl,
      sourceVisualUrl,
      sourceVoiceUrl: voiceUrl,
      voiceScriptUsed: scriptUsed,
      onScreenTextUsed: onScreenText,
      ...ostCuePersistFields({
        ostAppearAfterSeconds,
        ostHideAtSeconds,
        ostTitleColor,
        ostTitleColorHex,
        ostHeadlines,
      }),
      ostLayoutVersion: OST_LAYOUT_VERSION,
      ostAnimationPreset: resolveOstAnimationPreset(),
      sourceRevision,
      storageProvider: storedVideo.storageProvider,
      storageFileId: storedVideo.storageFileId,
      attempt,
      requestedAt,
      startedAt: requestedAt,
      completedAt,
      updatedAt: completedAt,
    };
    ({ bundle } = await persistComposedVideo(
      bundle,
      shortPkg,
      sceneId,
      composedVideo
    ));
    traceShortRenderEnd({
      atomId,
      atomRevision,
      sceneId,
      assetKind: "compose",
      outcome: "succeeded",
      durationMs: Date.now() - startedMs,
      provider: media.provider,
    });
    return {
      ok: true,
      status: 200,
      atomId,
      sceneId,
      composedVideo,
      bundle,
      message: "Scene MP4 composed",
    };
  } catch (err) {
    if (err instanceof StalePackagePersistError) {
      traceShortRenderEnd({
        atomId,
        atomRevision,
        sceneId,
        assetKind: "compose",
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
    const fullMessage =
      err instanceof Error ? err.message : "Scene composition failed";
    // Log unsliced: FFmpeg puts its banner first and the real error last, so a
    // head slice hides the cause.
    console.error("[short-compose] provider_failed:", fullMessage);
    const message = fullMessage.slice(-500);
    const completedAt = new Date().toISOString();
    const composedVideo: SceneComposedVideoState = {
      status: "failed",
      ...priorSucceededAssetFields(priorComposed),
      sourceImageUrl: imageUrl,
      sourceVisualUrl,
      sourceVoiceUrl: voiceUrl,
      voiceScriptUsed: scriptUsed,
      onScreenTextUsed: onScreenText,
      ...ostCuePersistFields({
        ostAppearAfterSeconds,
        ostHideAtSeconds,
        ostTitleColor,
        ostTitleColorHex,
        ostHeadlines,
      }),
      sourceRevision,
      attempt,
      requestedAt,
      startedAt: requestedAt,
      completedAt,
      updatedAt: completedAt,
      error: {
        code: "short_compose.provider_failed",
        message,
        retryable: true,
      },
    };
    try {
      ({ bundle } = await persistComposedVideo(
        bundle,
        shortPkg,
        sceneId,
        composedVideo
      ));
    } catch {
      /* best-effort — including stale after clean-slate reset */
    }
    return {
      ok: false,
      status: 502,
      error: message,
      code: "short_compose.provider_failed",
      bundle,
      composedVideo,
    };
  }
}
