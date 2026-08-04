/**
 * Display / planning duration for a scene.
 * Final compose authority remains `scene.voice.durationSeconds` when present.
 * `scene.durationSeconds` is a derived cache only — never preferred over voice.
 */
export const DEFAULT_EMPTY_SCENE_SECONDS = 5;

export type SceneDurationSource = {
  voice?: { durationSeconds?: number } | null;
  durationSeconds?: number;
};

export function effectiveSceneDuration(
  scene: SceneDurationSource,
  defaultSeconds: number = DEFAULT_EMPTY_SCENE_SECONDS
): number {
  const voice = scene.voice?.durationSeconds;
  if (voice != null && Number.isFinite(voice) && voice > 0) return voice;

  const planned = scene.durationSeconds;
  if (planned != null && Number.isFinite(planned) && planned > 0) {
    return planned;
  }

  return defaultSeconds;
}
