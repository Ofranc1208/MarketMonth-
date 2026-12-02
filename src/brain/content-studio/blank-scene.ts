import type { SceneCard } from "@/brain/content-studio/schemas/format-package";

const hasText = (value?: string | null): boolean => Boolean(value?.trim());

/**
 * A blank scene is an untouched scaffold slot: no saved prompt text and no
 * asset of any kind. Manual storyboards always carry at least
 * YOUTUBE_SHORT_SCENE_COUNT_MIN slots, so a Short with fewer filled scenes
 * legitimately has blanks. Blank scenes are skipped by Build Full Video and
 * by Final Short assembly; a scene with *any* content is never blank and must
 * be fully ready before the package can assemble.
 *
 * Leaf module — imported by both content-studio readiness and
 * channels/youtube-short assembly, so it must not import either.
 */
export function isBlankScene(scene: SceneCard): boolean {
  if (hasText(scene.narration)) return false;
  if (hasText(scene.visualPrompt)) return false;
  if (hasText(scene.motionPrompt)) return false;
  if (hasText(scene.onScreenText)) return false;
  if (hasText(scene.render?.assetUrl)) return false;
  if (hasText(scene.voice?.assetUrl)) return false;
  if (hasText(scene.video?.assetUrl)) return false;
  if (hasText(scene.video?.lastSuccessfulAsset?.assetUrl)) return false;
  if (hasText(scene.composedVideo?.assetUrl)) return false;
  return true;
}

/** Scenes that take part in the Short, in storyboard order. */
export function filledScenesInOrder<T extends SceneCard>(scenes: T[]): T[] {
  return [...scenes]
    .sort((a, b) => a.order - b.order)
    .filter((s) => !isBlankScene(s));
}
