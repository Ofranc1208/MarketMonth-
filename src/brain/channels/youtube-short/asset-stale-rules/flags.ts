import {
  effectiveOnScreenText,
  ostHeadlinesEq,
} from "@/brain/content-studio/on-screen-text-spec";
import type { SceneCard } from "@/brain/content-studio/schemas/format-package";

import { OPERATOR_STILL_PROVIDER } from "../scene-render-state";
import { OPERATOR_VIDEO_PROVIDER } from "../scene-video-state";
import { textEq } from "./internal";
import type { SceneStaleFlags } from "./types";

function isOperatorImportedStill(scene: SceneCard): boolean {
  return (
    scene.render?.provider === OPERATOR_STILL_PROVIDER &&
    Boolean(scene.render.assetUrl?.trim())
  );
}

function isOperatorImportedVideo(scene: SceneCard): boolean {
  const video = scene.video;
  return (
    video?.provider === OPERATOR_VIDEO_PROVIDER &&
    Boolean(
      video.assetUrl?.trim() || video.lastSuccessfulAsset?.assetUrl?.trim()
    )
  );
}

/**
 * Derive which assets become stale when scene source fields change.
 * Rules (manual Short production loop):
 * - onScreenText → composedVideo
 * - narration / voiceDirection → voice, composedVideo
 * - visualPrompt / assetType → render, video, composedVideo
 *   (operator-imported stills are the plate — field edits never stale them)
 * - motionPrompt → video, composedVideo
 *   (operator-imported clips stay current — field edits never stale them)
 * - characterId → render, video, composedVideo (character joins or leaves)
 */
export function computeSceneStaleFlags(
  before: SceneCard,
  after: SceneCard
): SceneStaleFlags {
  const ostChanged =
    !textEq(effectiveOnScreenText(before), effectiveOnScreenText(after)) ||
    !ostHeadlinesEq(before.ostHeadlines, after.ostHeadlines) ||
    (before.ostAppearAfterSeconds ?? null) !==
      (after.ostAppearAfterSeconds ?? null) ||
    (before.ostHideAtSeconds ?? null) !== (after.ostHideAtSeconds ?? null) ||
    (before.ostTitleColor ?? "sage") !== (after.ostTitleColor ?? "sage") ||
    (before.ostTitleColorHex ?? null) !== (after.ostTitleColorHex ?? null);
  const narrationChanged = !textEq(before.narration, after.narration);
  const voiceDirectionChanged = !textEq(
    before.voiceDirection,
    after.voiceDirection
  );
  const visualChanged = !textEq(before.visualPrompt, after.visualPrompt);
  const assetTypeChanged =
    (before.assetType ?? "image") !== (after.assetType ?? "image");
  const motionChanged = !textEq(before.motionPrompt, after.motionPrompt);
  const characterChanged = !textEq(before.characterId, after.characterId);

  const importedStill =
    isOperatorImportedStill(before) || isOperatorImportedStill(after);
  const importedVideo =
    isOperatorImportedVideo(before) || isOperatorImportedVideo(after);
  const render = importedStill
    ? false
    : visualChanged || assetTypeChanged || characterChanged;
  const voice = narrationChanged || voiceDirectionChanged;
  const video = importedVideo
    ? false
    : visualChanged || assetTypeChanged || motionChanged || characterChanged;
  const composedVideo =
    ostChanged ||
    narrationChanged ||
    voiceDirectionChanged ||
    visualChanged ||
    assetTypeChanged ||
    motionChanged ||
    characterChanged;

  return { render, voice, video, composedVideo };
}
