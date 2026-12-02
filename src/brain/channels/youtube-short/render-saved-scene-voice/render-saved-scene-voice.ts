import type {
  ContentProductionBundle,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";
import {
  defaultVoiceProviderConfig,
  generateVoice,
  uploadSceneVoice,
} from "@/brain/render";

import { priorSucceededAssetFields } from "../in-flight-guard";
import { StalePackagePersistError } from "../persist-short-package";
import {
  renderStepLockKey,
  withRenderStepLock,
} from "../render-step-lock";
import {
  currentVoiceSourceRevision,
  verifySceneContentRevision,
  type ContentRevisionStale,
} from "../scene-source-revision";
import type { SceneVoiceState } from "../scene-voice-state";
import {
  traceShortRenderEnd,
  traceShortRenderStart,
} from "../short-pipeline-trace";

import { persistSceneVoice } from "./persist-scene-voice";
import { prepareSceneVoice } from "./prepare-scene-voice";
import type {
  RenderSavedSceneVoiceDeps,
  RenderSavedSceneVoiceInput,
  RenderSavedSceneVoiceResult,
} from "./types";

/**
 * Generate voiceover for one saved Short scene from durable narration.
 * Live when MM_VOICE_RENDER=live; otherwise persists stubbed state.
 */
export async function renderYouTubeShortSavedSceneVoice(
  input: RenderSavedSceneVoiceInput,
  deps: RenderSavedSceneVoiceDeps = {}
): Promise<RenderSavedSceneVoiceResult> {
  return withRenderStepLock(
    renderStepLockKey("voice", input.atomId, input.sceneId),
    () => renderYouTubeShortSavedSceneVoiceLocked(input, deps)
  );
}

async function failStaleVoice(args: {
  check: ContentRevisionStale;
  atomId: string;
  sceneId: string;
  sourceRevision: string;
  narration: string;
  attempt: number;
  requestedAt: string;
  priorVoice: SceneVoiceState | undefined;
  bundle: ContentProductionBundle;
  shortPkg: YouTubeShortFormatPackage;
}): Promise<RenderSavedSceneVoiceResult> {
  let bundle = args.check.bundle ?? args.bundle;
  if (args.check.stillOurs) {
    const completedAt = new Date().toISOString();
    const stale: SceneVoiceState = {
      status: "failed",
      ...priorSucceededAssetFields(args.priorVoice),
      scriptUsed: args.narration,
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
      ({ bundle } = await persistSceneVoice(
        args.bundle,
        args.shortPkg,
        args.sceneId,
        stale
      ));
    } catch {
      /* best-effort — including clean-slate stale package */
    }
    return {
      ok: false,
      status: 409,
      error: args.check.message,
      code: args.check.code,
      bundle,
      voice: stale,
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

async function renderYouTubeShortSavedSceneVoiceLocked(
  input: RenderSavedSceneVoiceInput,
  deps: RenderSavedSceneVoiceDeps
): Promise<RenderSavedSceneVoiceResult> {
  const preparedOutcome = await prepareSceneVoice(input);
  if (!preparedOutcome.ok) return preparedOutcome.result;

  let { bundle, shortPkg } = preparedOutcome.prepared;
  const {
    atomId,
    sceneId,
    narration,
    voiceDirection,
    narratorVoice,
    sourceRevision,
    attempt,
    priorVoice,
  } = preparedOutcome.prepared;
  const atomRevision = bundle.atomRevision;
  const startedMs = Date.now();
  traceShortRenderStart({
    atomId,
    atomRevision,
    sceneId,
    assetKind: "voice",
    attempt,
    sourceRevision,
  });

  const requestedAt = new Date().toISOString();
  const running: SceneVoiceState = {
    status: "running",
    requestedAt,
    startedAt: requestedAt,
    attempt,
    updatedAt: requestedAt,
    scriptUsed: narration,
    sourceRevision,
    ...(voiceDirection ? { voiceDirectionUsed: voiceDirection } : {}),
  };
  try {
    ({ bundle, shortPkg } = await persistSceneVoice(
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

  const runGenerate = deps.generateVoice ?? generateVoice;
  const runUpload = deps.uploadSceneVoice ?? uploadSceneVoice;

  try {
    const media = await runGenerate(
      narration,
      defaultVoiceProviderConfig(),
      undefined,
      {
        ...(voiceDirection ? { voiceDirection } : {}),
        voiceName: narratorVoice,
      }
    );
    const completedAt = new Date().toISOString();

    const revisionCheck = verifySceneContentRevision({
      atomId,
      atomRevision,
      sceneId,
      expectedRevision: sourceRevision,
      computeCurrent: (scene) => currentVoiceSourceRevision(scene),
      assetField: "voice",
      codePrefix: "short_voice",
    });
    if (!revisionCheck.ok) {
      traceShortRenderEnd({
        atomId,
        atomRevision,
        sceneId,
        assetKind: "voice",
        outcome: "stale_revision",
        errorCode: revisionCheck.code,
        durationMs: Date.now() - startedMs,
      });
      return failStaleVoice({
        check: revisionCheck,
        atomId,
        sceneId,
        sourceRevision,
        narration,
        attempt,
        requestedAt,
        priorVoice,
        bundle: revisionCheck.bundle ?? bundle,
        shortPkg,
      });
    }
    bundle = revisionCheck.bundle;
    shortPkg = revisionCheck.shortPkg;

    if (media.status === "stubbed" || media.status === "skipped") {
      const voice: SceneVoiceState = {
        status: media.status === "stubbed" ? "stubbed" : "idle",
        provider: media.provider,
        model: media.model,
        assetRef: media.asset_ref || undefined,
        scriptUsed: media.script_used,
        sourceRevision,
        ...(voiceDirection ? { voiceDirectionUsed: voiceDirection } : {}),
        voiceNameUsed: narratorVoice,
        attempt,
        requestedAt,
        startedAt: requestedAt,
        completedAt,
        updatedAt: completedAt,
      };
      ({ bundle, shortPkg } = await persistSceneVoice(
        bundle,
        shortPkg,
        sceneId,
        voice
      ));
      traceShortRenderEnd({
        atomId,
        atomRevision,
        sceneId,
        assetKind: "voice",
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
        voice,
        bundle,
        message:
          media.status === "stubbed"
            ? "Voice stubbed (set MM_VOICE_RENDER=live for TTS)"
            : "Voice skipped — empty narration",
      };
    }

    if (!media.bytes?.length) {
      throw new Error("Voice provider returned no audio bytes");
    }

    const storedAudio = await runUpload({
      atomId,
      sceneId,
      bytes: media.bytes,
      mimeType: media.mimeType || "audio/mpeg",
    });

    const voice: SceneVoiceState = {
      status: "succeeded",
      provider: media.provider,
      model: media.model,
      assetRef: storedAudio.assetRef,
      assetUrl: storedAudio.assetUrl,
      mimeType: storedAudio.mimeType,
      ...(media.durationSeconds != null && media.durationSeconds > 0
        ? { durationSeconds: media.durationSeconds }
        : {}),
      scriptUsed: media.script_used,
      sourceRevision,
      ...(voiceDirection ? { voiceDirectionUsed: voiceDirection } : {}),
      voiceNameUsed: narratorVoice,
      storageProvider: storedAudio.storageProvider,
      storageFileId: storedAudio.storageFileId,
      attempt,
      requestedAt,
      startedAt: requestedAt,
      completedAt,
      updatedAt: completedAt,
    };
    ({ bundle } = await persistSceneVoice(bundle, shortPkg, sceneId, voice));
    traceShortRenderEnd({
      atomId,
      atomRevision,
      sceneId,
      assetKind: "voice",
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
      voice,
      bundle,
      message: "Voice generated",
    };
  } catch (err) {
    if (err instanceof StalePackagePersistError) {
      traceShortRenderEnd({
        atomId,
        atomRevision,
        sceneId,
        assetKind: "voice",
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
      err instanceof Error ? err.message.slice(0, 400) : "Voice generation failed";
    const completedAt = new Date().toISOString();
    const voice: SceneVoiceState = {
      status: "failed",
      ...priorSucceededAssetFields(priorVoice),
      scriptUsed: narration,
      sourceRevision,
      attempt,
      requestedAt,
      startedAt: requestedAt,
      completedAt,
      updatedAt: completedAt,
      error: {
        code: "short_voice.provider_failed",
        message,
        retryable: true,
      },
    };
    try {
      ({ bundle } = await persistSceneVoice(bundle, shortPkg, sceneId, voice));
    } catch {
      /* best-effort — including stale after clean-slate reset */
    }
    traceShortRenderEnd({
      atomId,
      atomRevision,
      sceneId,
      assetKind: "voice",
      outcome: "failed",
      errorCode: "short_voice.provider_failed",
      durationMs: Date.now() - startedMs,
    });
    return {
      ok: false,
      status: 502,
      error: message,
      code: "short_voice.provider_failed",
      bundle,
      voice,
    };
  }
}
