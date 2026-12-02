import {
  classifyVideoProviderFailure,
  type ClassifyVideoFailureContext,
} from "@/brain/channels/youtube-short/render-saved-scene-video/classify-video-provider-error";
import {
  defaultVideoProviderConfig,
  generateVideo,
  type GeneratedVideoMedia,
  type VideoGenerateDeps,
} from "../../generate-video";
import type {
  ClassifiedFailure,
  ClassifyContext,
  DurationPlan,
  EngineHealth,
  EngineJobState,
  EngineSubmitInput,
  EngineSubmitResult,
  VideoEngine,
} from "../contract";

/**
 * Thin wrapper. Calls existing generateVideo with video_provider pinned to
 * "veo" so MM_VIDEO_PROVIDER=runpod-comfy cannot make the Veo path throw.
 * Does not edit any veo-* file or generate-video.ts.
 */
export function createVeoEngine(deps: VideoGenerateDeps = {}): VideoEngine {
  return {
    id: "veo",

    async healthCheck(): Promise<EngineHealth> {
      const live = process.env.MM_VIDEO_RENDER?.trim().toLowerCase() === "live";
      if (!live) {
        return {
          ok: true,
          runtime: { engine: "veo" },
        };
      }
      if (!process.env.GEMINI_API_KEY?.trim()) {
        return {
          ok: false,
          code: "short_video.veo_missing_key",
          message: "GEMINI_API_KEY is required when using Google Veo",
          retryable: false,
        };
      }
      return { ok: true, runtime: { engine: "veo" } };
    },

    normalizeDuration(targetSeconds: number): DurationPlan {
      const config = defaultVideoProviderConfig({
        ...(targetSeconds > 0 ? { voiceDurationSeconds: targetSeconds } : {}),
      });
      return {
        requestedSeconds: config.durationSeconds,
        note: "Omni clips are 3–10s and trimmed to 4 | 6 | 8",
      };
    },

    async submit(input: EngineSubmitInput): Promise<EngineSubmitResult> {
      const base = defaultVideoProviderConfig({
        ...(input.voiceDurationSeconds != null && input.voiceDurationSeconds > 0
          ? { voiceDurationSeconds: input.voiceDurationSeconds }
          : {}),
      });
      const media = await generateVideo(
        {
          prompt: input.prompt,
          imageBytes: input.imageBytes,
          imageMimeType: input.imageMimeType,
        },
        { ...base, video_provider: "veo" },
        deps
      );
      return { kind: "completed", media };
    },

    async getStatus(_jobId: string): Promise<EngineJobState> {
      return { state: "unknown" };
    },

    async getResult(_jobId: string): Promise<GeneratedVideoMedia> {
      throw new Error("Veo jobs complete inside submit — getResult is not used");
    },

    classifyError(err: unknown, ctx: ClassifyContext): ClassifiedFailure {
      const veoCtx: ClassifyVideoFailureContext = {
        sourceRevision: ctx.sourceRevision,
        priorEmptyAttempts: ctx.priorEmptyAttempts,
        priorEmptyRevision: ctx.priorEmptyRevision,
        priorAudioAttempts: ctx.priorAudioAttempts,
        priorAudioRevision: ctx.priorAudioRevision,
      };
      const classified = classifyVideoProviderFailure(err, veoCtx);
      return classified;
    },
  };
}

export const veoEngine: VideoEngine = createVeoEngine();
