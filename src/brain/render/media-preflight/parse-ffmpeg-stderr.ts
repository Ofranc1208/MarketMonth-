import type { StreamInfo } from "./types";

/** Parse `Duration: HH:MM:SS.cs` from ffmpeg -i stderr. Shared by compose + preflight. */
export function parseFfmpegDurationSeconds(stderr: string): number | null {
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (![h, min, sec].every((n) => Number.isFinite(n))) return null;
  const total = h * 3600 + min * 60 + sec;
  return total > 0 ? total : null;
}

export function parseStreamInfoFromStderr(stderr: string): StreamInfo {
  const durationSeconds = parseFfmpegDurationSeconds(stderr);

  const streamPrefix = String.raw`Stream #\d+:\d+(?:\[[^\]]*\])?(?:\([^)]*\))?`;
  const videoMatch = stderr.match(
    new RegExp(`${streamPrefix}: Video:[\\s\\S]*?(\\d{2,5})x(\\d{2,5})`)
  );
  const width = videoMatch ? Number(videoMatch[1]) : null;
  const height = videoMatch ? Number(videoMatch[2]) : null;
  const hasVideo = new RegExp(`${streamPrefix}: Video:`).test(stderr);
  const hasAudio = new RegExp(`${streamPrefix}: Audio:`).test(stderr);

  return {
    durationSeconds,
    width: Number.isFinite(width) ? width : null,
    height: Number.isFinite(height) ? height : null,
    hasVideo,
    hasAudio,
  };
}
