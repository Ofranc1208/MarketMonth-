/** H3 legal clip length: 5–15 seconds. Local nodes take frames as 17n+5. */
export const H3_MIN_SECONDS = 5;
export const H3_MAX_SECONDS = 15;
export const H3_FPS = 24;

export function clampH3Seconds(targetSeconds: number): number {
  if (!(targetSeconds > 0) || !Number.isFinite(targetSeconds)) {
    return H3_MIN_SECONDS;
  }
  const rounded = Math.round(targetSeconds);
  return Math.min(H3_MAX_SECONDS, Math.max(H3_MIN_SECONDS, rounded));
}

/**
 * Nearest legal H3 frame count (17n + 5) that covers the requested seconds
 * at {@link H3_FPS}, preferring at-or-above the target.
 */
export function framesForH3(targetSeconds: number): number {
  const seconds = clampH3Seconds(targetSeconds);
  const targetFrames = seconds * H3_FPS;
  const n = Math.max(0, Math.ceil((targetFrames - 5) / 17));
  return 17 * n + 5;
}

export function normalizeH3Duration(targetSeconds: number): {
  requestedSeconds: number;
  frames: number;
  note: string;
} {
  const requestedSeconds = clampH3Seconds(targetSeconds);
  const frames = framesForH3(requestedSeconds);
  return {
    requestedSeconds,
    frames,
    note: `H3 ${requestedSeconds}s @ ${H3_FPS}fps → ${frames} frames (17n+5)`,
  };
}
