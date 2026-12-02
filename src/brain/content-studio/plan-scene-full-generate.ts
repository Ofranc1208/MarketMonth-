import { OPERATOR_STILL_PROVIDER } from "@/brain/channels/youtube-short/scene-render-state";
import { operatorAcceptedMatchesScene } from "@/brain/channels/youtube-short/scene-video-last-good";
import { OPERATOR_VIDEO_PROVIDER } from "@/brain/channels/youtube-short/scene-video-state";

import { composeEffectiveVeoPrompt } from "./compose-effective-veo-prompt";
import type { SceneCard } from "./schemas/format-package";
import {
  effectiveOnScreenText,
  normalizeOstHeadlinesStamp,
  ostCueEq,
  ostProvenanceMatches,
  resolveOstTitleColorHex,
  type OstHeadline,
} from "./on-screen-text-layout-metrics";

export type SceneFullGenerateEdits = {
  visualPrompt: string;
  narration: string;
  voiceDirection: string;
  onScreenText: string;
  ostAppearAfterSeconds?: number | null;
  ostHideAtSeconds?: number | null;
  ostTitleColor?: string | null;
  ostTitleColorHex?: string | null;
  ostHeadlines?: readonly OstHeadline[] | null;
  motionPrompt: string;
  assetType: "image" | "video";
  /** Resolved Gemini voice. Absent → do not compare against older audio. */
  narratorVoice?: string;
};

export type SceneFullGenerateStep = "reuse" | "generate" | "skip";

export type SceneFullGeneratePlan = {
  save: boolean;
  image: SceneFullGenerateStep;
  voice: SceneFullGenerateStep;
  veo: SceneFullGenerateStep;
  compose: SceneFullGenerateStep;
};

function trimEq(a: string | undefined, b: string | undefined): boolean {
  return (a ?? "").trim() === (b ?? "").trim();
}

function hasSucceededUrl(
  status: string | undefined,
  url: string | undefined
): boolean {
  return status === "succeeded" && Boolean(url?.trim());
}

function hasOperatorImportedPlate(render: SceneCard["render"]): boolean {
  return (
    render?.provider === OPERATOR_STILL_PROVIDER &&
    Boolean(render.assetUrl?.trim()) &&
    render.status !== "failed"
  );
}

function hasOperatorImportedClip(video: SceneCard["video"]): boolean {
  return (
    video?.provider === OPERATOR_VIDEO_PROVIDER &&
    Boolean(video.assetUrl?.trim()) &&
    video.status !== "failed" &&
    video.status !== "running"
  );
}

/**
 * Soft-compare reuse planner for Generate Complete Scene.
 * Client-safe (no node:crypto). Cascade forces downstream regen.
 */
export function planSceneFullGenerate(input: {
  scene: SceneCard;
  target: SceneFullGenerateEdits;
  needsSave: boolean;
  /** Package-level GVS dirty — forces image (effective prompt includes GVS). */
  styleChanged?: boolean;
  /** Package-level Character dirty — forces image (effective prompt includes character). */
  characterChanged?: boolean;
  /** Kept for call-site stability. I2V ignores appearance/continuity text. */
  characterContinuity?: string;
}): SceneFullGeneratePlan {
  const {
    scene,
    target,
    needsSave,
    styleChanged = false,
    characterChanged = false,
  } = input;
  const assetType = target.assetType;

  const render = scene.render;
  const voice = scene.voice;
  const video = scene.video;
  const composed = scene.composedVideo;

  const importedStill = hasOperatorImportedPlate(render);
  const image: SceneFullGenerateStep = importedStill
    ? "reuse"
    : !styleChanged &&
        !characterChanged &&
        hasSucceededUrl(render?.status, render?.assetUrl) &&
        trimEq(render?.visualPromptUsed, target.visualPrompt) &&
        (render?.assetTypeUsed ?? "image") === assetType
      ? "reuse"
      : "generate";

  const recordedVoice = voice?.voiceNameUsed?.trim() ?? "";
  const requestedVoice = target.narratorVoice?.trim() ?? "";
  const voiceNameMatches =
    !recordedVoice || !requestedVoice || recordedVoice === requestedVoice;
  const narrationEmpty = target.narration.trim().length === 0;
  const finishedVideo =
    hasOperatorImportedClip(video) ||
    hasSucceededUrl(video?.status, video?.assetUrl);
  const voiceStep: SceneFullGenerateStep =
    narrationEmpty && finishedVideo
      ? "skip"
      : hasSucceededUrl(voice?.status, voice?.assetUrl) &&
          trimEq(voice?.scriptUsed, target.narration) &&
          trimEq(voice?.voiceDirectionUsed, target.voiceDirection) &&
          voiceNameMatches
        ? "reuse"
        : "generate";

  const expectedVeoPrompt = composeEffectiveVeoPrompt({
    motionPrompt: target.motionPrompt,
    visualPrompt: target.visualPrompt,
    narration: target.narration,
    voiceDirection: target.voiceDirection,
  });
  const stillUrl = render?.assetUrl?.trim() || "";

  // Operator approved this clip for the current still + motion prompt; a still
  // swap that kept the same picture must not burn another Veo submission.
  const operatorAcceptedClip =
    Boolean(video?.assetUrl?.trim()) &&
    video?.status !== "running" &&
    operatorAcceptedMatchesScene(video?.operatorAcceptedAsset, {
      motionPrompt: target.motionPrompt,
      render,
    });

  let veo: SceneFullGenerateStep =
    assetType === "image"
      ? "skip"
      : hasOperatorImportedClip(video)
        ? "reuse"
        : image === "reuse" &&
            (operatorAcceptedClip ||
              (hasSucceededUrl(video?.status, video?.assetUrl) &&
                trimEq(video?.promptUsed, expectedVeoPrompt) &&
                trimEq(video?.sourceImageUrl, stillUrl)))
          ? "reuse"
          : "generate";

  const plateUrl =
    assetType === "video"
      ? video?.assetUrl?.trim() || ""
      : stillUrl;
  const composedVisualOk = composed?.sourceVisualUrl
    ? trimEq(composed.sourceVisualUrl, plateUrl)
    : assetType === "image"
      ? trimEq(composed?.sourceImageUrl, stillUrl)
      : false;

  let compose: SceneFullGenerateStep =
    hasSucceededUrl(composed?.status, composed?.assetUrl) &&
    trimEq(
      composed?.onScreenTextUsed,
      effectiveOnScreenText({
        ostHeadlines: target.ostHeadlines,
        onScreenText: target.onScreenText,
      })
    ) &&
    (composed?.ostHeadlinesUsed ?? null) ===
      normalizeOstHeadlinesStamp(target.ostHeadlines) &&
    ostCueEq(composed?.ostAppearAfterUsed, target.ostAppearAfterSeconds) &&
    ostCueEq(composed?.ostHideAtUsed, target.ostHideAtSeconds) &&
    ((target.ostTitleColor == null &&
      target.ostTitleColorHex == null &&
      composed?.ostTitleColorUsed == null &&
      composed?.ostTitleColorHexUsed == null) ||
      resolveOstTitleColorHex(
        composed?.ostTitleColorUsed,
        composed?.ostTitleColorHexUsed
      ) ===
        resolveOstTitleColorHex(target.ostTitleColor, target.ostTitleColorHex)) &&
    trimEq(composed?.voiceScriptUsed, target.narration) &&
    trimEq(composed?.sourceVoiceUrl, voice?.assetUrl) &&
    composedVisualOk &&
    ostProvenanceMatches(composed) &&
    image === "reuse" &&
    voiceStep === "reuse" &&
    (veo === "skip" || veo === "reuse")
      ? "reuse"
      : "generate";

  // Cascade: upstream generate forces downstream generate (not skip).
  if (image === "generate") {
    if (veo !== "skip") veo = "generate";
    compose = "generate";
  }
  if (voiceStep === "generate") {
    compose = "generate";
  }
  if (veo === "generate") {
    compose = "generate";
  }
  const titles = effectiveOnScreenText({
    ostHeadlines: target.ostHeadlines,
    onScreenText: target.onScreenText,
  }).trim();
  if (
    narrationEmpty &&
    finishedVideo &&
    !titles &&
    image !== "generate" &&
    veo !== "generate"
  ) {
    compose = "skip";
  }

  return {
    save: needsSave,
    image,
    voice: voiceStep,
    veo,
    compose,
  };
}
