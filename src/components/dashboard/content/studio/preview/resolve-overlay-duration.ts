import { effectiveSceneDuration } from "@/brain/content-studio";

/**
 * Single duration source for OST timing + preview clocks.
 * Prefer voice → scene.durationSeconds → default (5s). No silent 6s / composed fork.
 */
export function resolveOverlayDurationSeconds(scene: {
  durationSeconds?: number;
  voice?: { durationSeconds?: number } | null;
} | null | undefined): number {
  if (!scene) return effectiveSceneDuration({});
  return effectiveSceneDuration({
    durationSeconds: scene.durationSeconds,
    voice:
      scene.voice?.durationSeconds != null
        ? { durationSeconds: scene.voice.durationSeconds }
        : undefined,
  });
}

export function formatPreviewClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}
