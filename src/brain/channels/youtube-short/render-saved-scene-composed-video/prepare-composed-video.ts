import { buildOnScreenTextLayout } from "@/brain/content-studio/on-screen-text-layout";
import {
  OST_LAYOUT_VERSION,
  effectiveOnScreenText,
  hasOstHeadlines,
  resolveOstAnimationPreset,
  type OstHeadline,
} from "@/brain/content-studio/on-screen-text-layout-metrics";
import {
  defaultComposeOutputSpec,
  type ComposeSceneVideoRequest,
} from "@/brain/render";

import { isAssetCurrent, isAssetStale } from "../asset-stale-rules";
import {
  lastSuccessfulMatchesScene,
  lastSuccessfulPreviewUrl,
  resolveLastSuccessfulAsset,
} from "../scene-video-last-good";
import {
  checkInFlight,
  nextAttempt,
  priorSucceededAssetFields,
} from "../in-flight-guard";
import type { ResolvedLockedShortScene } from "../resolve-locked-short-scene";
import { resolveLockedShortScene } from "../resolve-locked-short-scene";
import type { SceneComposedVideoState } from "../scene-composed-video-state";
import { hashSceneComposeSource } from "../scene-source-revision";

import { persistComposedVideo } from "./persist-composed-video";
import type {
  RenderSavedSceneComposedVideoInput,
  RenderSavedSceneComposedVideoResult,
} from "./types";

const NARRATION_DRIFT_MESSAGE =
  "Saved narration has changed since this voice was generated. Regenerate Voice before composing the scene.";

export type PreparedComposedVideo = ResolvedLockedShortScene & {
  visual: ComposeSceneVideoRequest["visual"];
  stillUrl: string;
  voiceUrl: string;
  voiceDuration: number;
  scriptUsed: string;
  onScreenText: string;
  ostAppearAfterSeconds: number | null;
  ostHideAtSeconds: number | null;
  ostTitleColor: string;
  ostTitleColorHex: string | null;
  ostHeadlines: OstHeadline[] | null;
  /** Content revision for stale-result protection. */
  sourceRevision: string;
  composeRequest: ComposeSceneVideoRequest;
  attempt: number;
  priorComposed: SceneComposedVideoState | undefined;
};

export async function prepareComposedVideo(
  input: RenderSavedSceneComposedVideoInput
): Promise<
  | { ok: true; prepared: PreparedComposedVideo }
  | { ok: false; result: RenderSavedSceneComposedVideoResult }
> {
  const resolved = await resolveLockedShortScene({
    atomId: input.atomId,
    sceneId: input.sceneId,
    companyIdHint: input.companyIdHint,
    formatId: input.formatId,
    codePrefix: "short_compose",
    featureLabel: "scene composition",
    lockedAction: "composing scene video",
  });
  if (!resolved.ok) {
    return { ok: false, result: resolved };
  }

  let { bundle, shortPkg } = resolved.resolved;
  const { scene } = resolved.resolved;

  const inFlight = checkInFlight(scene.composedVideo, "compose");
  if (!inFlight.ok && inFlight.kind === "conflict") {
    return {
      ok: false,
      result: {
        ok: false,
        status: inFlight.status,
        error: inFlight.error,
        code: inFlight.code,
        bundle,
      },
    };
  }
  if (!inFlight.ok && inFlight.kind === "timed_out") {
    const now = new Date().toISOString();
    const recovered: SceneComposedVideoState = {
      ...scene.composedVideo,
      ...priorSucceededAssetFields(scene.composedVideo),
      status: "failed",
      updatedAt: now,
      completedAt: now,
      error: {
        code: inFlight.code,
        message: inFlight.error,
        retryable: true,
      },
    };
    ({ bundle, shortPkg } = await persistComposedVideo(
      bundle,
      shortPkg,
      resolved.resolved.sceneId,
      recovered
    ));
    // Explicit operator retry required — do not continue in this request.
    return {
      ok: false,
      result: {
        ok: false,
        status: 409,
        error: inFlight.error,
        code: inFlight.code,
        bundle,
        composedVideo: recovered,
      },
    };
  }

  const stillUrl = scene.render?.assetUrl?.trim() || "";
  if (isAssetStale(scene.render?.status)) {
    return {
      ok: false,
      result: {
        ok: false,
        status: 422,
        error:
          "Scene still is outdated — regenerate the image before composing",
        code: "short_compose.stale_still",
        bundle,
      },
    };
  }
  if (!isAssetCurrent(scene.render?.status) || !stillUrl) {
    return {
      ok: false,
      result: {
        ok: false,
        status: 422,
        error: "Generate a scene image first — composition needs a saved still",
        code: "short_compose.missing_still",
        bundle,
      },
    };
  }

  const voice = scene.voice;
  const voiceUrl = voice?.assetUrl?.trim() || "";
  const voiceDuration = voice?.durationSeconds;
  if (isAssetStale(voice?.status)) {
    return {
      ok: false,
      result: {
        ok: false,
        status: 422,
        error:
          "Scene voice is outdated — regenerate voice before composing",
        code: "short_compose.stale_voice",
        bundle,
      },
    };
  }
  if (
    !isAssetCurrent(voice?.status) ||
    !voiceUrl ||
    voiceDuration == null ||
    !(voiceDuration > 0)
  ) {
    return {
      ok: false,
      result: {
        ok: false,
        status: 422,
        error:
          "Generate scene voice with a verified duration before composing the MP4",
        code: "short_compose.missing_voice",
        bundle,
      },
    };
  }

  const scriptUsed = voice?.scriptUsed?.trim() ?? "";
  if (!scriptUsed) {
    return {
      ok: false,
      result: {
        ok: false,
        status: 422,
        error: "Voice is missing scriptUsed — regenerate voice before composing",
        code: "short_compose.missing_voice_script",
        bundle,
      },
    };
  }
  if (scene.narration.trim() !== scriptUsed) {
    return {
      ok: false,
      result: {
        ok: false,
        status: 422,
        error: NARRATION_DRIFT_MESSAGE,
        code: "short_compose.narration_drift",
        bundle,
      },
    };
  }

  const assetType = scene.assetType ?? "image";
  let visual: ComposeSceneVideoRequest["visual"] = {
    kind: "still",
    url: stillUrl,
  };

  if (assetType === "video") {
    const last = resolveLastSuccessfulAsset(scene.video);
    const motionUrl = lastSuccessfulPreviewUrl(scene.video) ?? "";
    const motionCurrent = lastSuccessfulMatchesScene(last, scene);
    if (last && !motionCurrent) {
      return {
        ok: false,
        result: {
          ok: false,
          status: 422,
          error:
            "Scene motion is outdated — regenerate video before composing",
          code: "short_compose.stale_motion",
          bundle,
        },
      };
    }
    if (isAssetStale(scene.video?.status) && !motionCurrent) {
      return {
        ok: false,
        result: {
          ok: false,
          status: 422,
          error:
            "Scene motion is outdated — regenerate video before composing",
          code: "short_compose.stale_motion",
          bundle,
        },
      };
    }
    if (!motionCurrent || !motionUrl) {
      return {
        ok: false,
        result: {
          ok: false,
          status: 422,
          error:
            "Generate and approve scene video first — composition needs a saved motion clip",
          code: "short_compose.missing_motion",
          bundle,
        },
      };
    }
    visual = { kind: "motion", url: motionUrl };
  }

  const onScreenText = effectiveOnScreenText(scene);
  const ostAppearAfterSeconds = scene.ostAppearAfterSeconds ?? null;
  const ostHideAtSeconds = scene.ostHideAtSeconds ?? null;
  const ostTitleColor = scene.ostTitleColor ?? "sage";
  const ostTitleColorHex = scene.ostTitleColorHex ?? null;
  const ostHeadlines = hasOstHeadlines(scene.ostHeadlines)
    ? [scene.ostHeadlines[0]!, scene.ostHeadlines[1] ?? scene.ostHeadlines[0]!]
    : null;
  const layout = buildOnScreenTextLayout({
    onScreenText,
    sceneOrder: scene.order,
    ostHeadlines,
  });
  const composeRequest: ComposeSceneVideoRequest = {
    visual,
    audioUrl: voiceUrl,
    durationSeconds: voiceDuration,
    output: defaultComposeOutputSpec(),
    titleOverlay: {
      titleLines: layout.titleLines,
      supportingText: layout.support,
      supportingLines: layout.supportLines,
      disclaimer: layout.disclaimer,
      sceneLabel: layout.sceneLabel,
      roleBadge: layout.roleBadge,
      showSceneBadge: layout.showSceneBadge,
      accentLine: layout.accentLine,
      accentWord: layout.accentWord,
      appearAfterSeconds: ostAppearAfterSeconds,
      hideAtSeconds: ostHideAtSeconds,
      titleColorPreset: ostTitleColor,
      titleColorHex: ostTitleColorHex,
      headlines: ostHeadlines,
    },
  };
  const sourceRevision = hashSceneComposeSource({
    onScreenText,
    narration: scene.narration,
    voiceScriptUsed: scriptUsed,
    sourceVoiceUrl: voiceUrl,
    sourceVisualUrl: visual.url,
    ostLayoutVersion: OST_LAYOUT_VERSION,
    ostAnimationPreset: resolveOstAnimationPreset(),
    ostAppearAfterSeconds,
    ostHideAtSeconds,
    ostTitleColor,
    ostTitleColorHex,
    ostHeadlines,
  });

  return {
    ok: true,
    prepared: {
      ...resolved.resolved,
      bundle,
      shortPkg,
      scene,
      visual,
      stillUrl,
      voiceUrl,
      voiceDuration,
      scriptUsed,
      onScreenText,
      ostAppearAfterSeconds,
      ostHideAtSeconds,
      ostTitleColor,
      ostTitleColorHex,
      ostHeadlines,
      sourceRevision,
      composeRequest,
      attempt: nextAttempt(scene.composedVideo),
      priorComposed: scene.composedVideo,
    },
  };
}
