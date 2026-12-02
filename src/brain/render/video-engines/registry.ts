import type { VideoEngine, VideoEngineId } from "./contract";
import { parseVideoEngineId } from "./contract";
import { h3Engine } from "./comfy-h3/engine";
import { veoEngine } from "./veo/engine";

const engines: Record<VideoEngineId, VideoEngine> = {
  veo: veoEngine,
  "runpod-comfy": h3Engine,
};

/**
 * Startup default is MiniMax H3. Env overrides; invalid/empty stays H3.
 * Does not silently coerce a bad explicit picker value — parse that separately.
 */
export function resolveDefaultVideoEngineId(): VideoEngineId {
  return parseVideoEngineId(process.env.MM_VIDEO_PROVIDER) ?? "runpod-comfy";
}

export function getVideoEngine(id: VideoEngineId): VideoEngine {
  return engines[id];
}

export function lookupVideoEngine(
  raw: string | null | undefined
): VideoEngine | null {
  const id = parseVideoEngineId(raw) ?? resolveDefaultVideoEngineId();
  return id ? engines[id] : null;
}

/** Test hook — swap an implementation without the other engine knowing. */
export function setVideoEngineForTests(
  id: VideoEngineId,
  engine: VideoEngine
): () => void {
  const prev = engines[id];
  engines[id] = engine;
  return () => {
    engines[id] = prev;
  };
}
