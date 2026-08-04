import type { SceneCard } from "@/brain/content-studio/schemas/format-package";

import { textEq } from "./internal";
import type { SceneStaleFlags } from "./types";

/**
 * Derive which assets become stale when scene source fields change.
 * Rules (manual Short production loop):
 * - onScreenText → composedVideo
 * - narration / voiceDirection → voice, composedVideo
 * - visualPrompt / assetType → render, video, composedVideo
 * - motionPrompt → video, composedVideo
 * - characterId → render, video, composedVideo (character joins or leaves)
 */
export function computeSceneStaleFlags(
  before: SceneCard,
  after: SceneCard
): SceneStaleFlags {
  const ostChanged = !textEq(before.onScreenText, after.onScreenText);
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

  const render = visualChanged || assetTypeChanged || characterChanged;
  const voice = narrationChanged || voiceDirectionChanged;
  const video =
    visualChanged || assetTypeChanged || motionChanged || characterChanged;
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
