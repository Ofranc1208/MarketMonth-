import {
  generateVeoVideo,
  resolveVeoPollConfig,
  type GeneratedVeoVideo,
} from "./adapters/veo-video-generate";

/**
 * Gemini Omni Flash via the Interactions API.
 * Veo 3.x preview ids shut down on 2026-10-22.
 * https://ai.google.dev/gemini-api/docs/deprecations
 */
export const VEO_VIDEO_MODEL_DEFAULT = "gemini-omni-1.1-flash";
export const VEO_VIDEO_RESOLUTION_DEFAULT = "720p";
export const VEO_VIDEO_ASPECT_RATIO_DEFAULT = "9:16";
/** Shorter clips cost less. Override with MM_VIDEO_DURATION_SECONDS. */
export const VEO_VIDEO_DURATION_DEFAULT = 4;
/**
 * Clip lengths we keep. Omni Flash output is about 3–10s and the Interactions
 * request does not pin an exact length, so longer files are trimmed to one of
 * these values. https://ai.google.dev/gemini-api/docs/models/gemini-omni-flash
 */
export const VEO_SUPPORTED_DURATION_SECONDS = [4, 6, 8] as const;

/** Google video model ids that now 404. A stale env value must not be sent. */
const RETIRED_GOOGLE_VIDEO_MODELS = new Set([
  "veo-2.0-generate-001",
  "veo-3.0-fast-generate-001",
  "veo-3.0-fast-generate-preview",
  "veo-3.0-generate-001",
  "veo-3.0-generate-preview",
  "veo-3.1-fast-generate-preview",
  "veo-3.1-generate-preview",
  "veo-3.1-lite-generate-preview",
  "gemini-omni-flash-preview",
]);

export function resolveActiveVideoModel(explicit?: string | null): string {
  const chosen = explicit?.trim() || VEO_VIDEO_MODEL_DEFAULT;
  if (RETIRED_GOOGLE_VIDEO_MODELS.has(chosen)) return VEO_VIDEO_MODEL_DEFAULT;
  return chosen;
}

/**
 * Pick the shortest kept clip length that covers `targetSeconds`,
 * or 8 seconds when the target is longer (compose will hold/pad).
 */
export function chooseSupportedVeoDuration(
  targetSeconds: number,
  supported: readonly number[] = VEO_SUPPORTED_DURATION_SECONDS
): number {
  const sorted = [...supported]
    .filter((n) => Number.isFinite(n) && n > 0)
    .map((n) => Math.floor(n))
    .sort((a, b) => a - b);
  if (sorted.length === 0) return VEO_VIDEO_DURATION_DEFAULT;
  if (!(targetSeconds > 0) || !Number.isFinite(targetSeconds)) {
    return sorted[0]!;
  }
  for (const d of sorted) {
    if (d >= targetSeconds) return d;
  }
  return sorted[sorted.length - 1]!;
}

export type VideoProviderConfig = {
  video_provider: string;
  video_model: string;
  resolution: string;
  aspectRatio: string;
  durationSeconds: number;
};

export type GeneratedVideoMedia = {
  status: "generated" | "stubbed" | "skipped";
  provider: string;
  model: string;
  asset_ref: string;
  prompt_used: string;
  resolution: string;
  aspectRatio: string;
  bytes?: Buffer;
  /** Untrimmed provider file. Preview uses `bytes`. */
  sourceBytes?: Buffer;
  mimeType?: string;
  durationSeconds?: number;
};

export type VideoGenerateDeps = {
  /** Test injection — bypasses Veo adapter network. */
  generateVeo?: typeof generateVeoVideo;
};

function resolveVideoMode(): "live" | "stub" {
  const mode = process.env.MM_VIDEO_RENDER?.trim().toLowerCase();
  if (mode === "live") return "live";
  return "stub";
}

function resolveLiveProvider(providerConfig: VideoProviderConfig): string {
  return (
    providerConfig.video_provider?.trim().toLowerCase() ||
    process.env.MM_VIDEO_PROVIDER?.trim().toLowerCase() ||
    ""
  );
}

function isSupportedVeoDurationSeconds(seconds: number): boolean {
  return (VEO_SUPPORTED_DURATION_SECONDS as readonly number[]).includes(seconds);
}

/**
 * Resolve the clip length we keep. `MM_VIDEO_DURATION_SECONDS` may override only
 * when it is exactly one of {@link VEO_SUPPORTED_DURATION_SECONDS} (4 | 6 | 8);
 * invalid env values are ignored (fall through to configured / default).
 */
function resolveDurationSeconds(configured: number): number {
  const fromEnv = Number(process.env.MM_VIDEO_DURATION_SECONDS);
  if (Number.isFinite(fromEnv) && fromEnv > 0) {
    const envSeconds = Math.floor(fromEnv);
    if (isSupportedVeoDurationSeconds(envSeconds)) return envSeconds;
  }
  if (configured > 0) {
    const configuredSeconds = Math.floor(configured);
    if (isSupportedVeoDurationSeconds(configuredSeconds)) {
      return configuredSeconds;
    }
    return chooseSupportedVeoDuration(configuredSeconds);
  }
  return VEO_VIDEO_DURATION_DEFAULT;
}

/**
 * Generate scene motion video from a still + visual prompt.
 * Live only when MM_VIDEO_RENDER=live and MM_VIDEO_PROVIDER=veo
 * (no silent provider switch).
 */
export async function generateVideo(
  input: {
    prompt: string;
    imageBytes: Buffer;
    imageMimeType: string;
  },
  providerConfig: VideoProviderConfig,
  deps: VideoGenerateDeps = {}
): Promise<GeneratedVideoMedia> {
  const prompt = input.prompt.trim();
  if (!prompt) {
    return {
      status: "skipped",
      provider: providerConfig.video_provider,
      model: providerConfig.video_model,
      asset_ref: "",
      prompt_used: "",
      resolution: providerConfig.resolution,
      aspectRatio: providerConfig.aspectRatio,
    };
  }

  const mode = resolveVideoMode();
  if (mode !== "live") {
    return {
      status: "stubbed",
      provider: providerConfig.video_provider,
      model: providerConfig.video_model,
      asset_ref: "stub://video/scene-motion",
      prompt_used: prompt,
      resolution: providerConfig.resolution,
      aspectRatio: providerConfig.aspectRatio,
    };
  }

  const provider = resolveLiveProvider(providerConfig);
  if (provider !== "veo") {
    throw new Error(
      "MM_VIDEO_PROVIDER=veo is required when MM_VIDEO_RENDER=live (no silent default)"
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required when MM_VIDEO_PROVIDER=veo");
  }
  if (!input.imageBytes.length) {
    throw new Error("Source still image bytes are required for image-to-video");
  }

  const model = resolveActiveVideoModel(
    providerConfig.video_model.trim() || process.env.MM_VIDEO_MODEL
  );
  const resolution =
    providerConfig.resolution.trim() ||
    process.env.MM_VIDEO_RESOLUTION?.trim() ||
    VEO_VIDEO_RESOLUTION_DEFAULT;
  const aspectRatio =
    providerConfig.aspectRatio.trim() || VEO_VIDEO_ASPECT_RATIO_DEFAULT;
  const durationSeconds = resolveDurationSeconds(providerConfig.durationSeconds);
  const poll = resolveVeoPollConfig();

  const veo = deps.generateVeo ?? generateVeoVideo;
  const media: GeneratedVeoVideo = await veo(
    {
      prompt,
      imageBytes: input.imageBytes,
      imageMimeType: input.imageMimeType || "image/png",
    },
    {
      config: {
        apiKey,
        model,
        resolution,
        aspectRatio,
        durationSeconds,
        pollIntervalMs: poll.pollIntervalMs,
        maxPollAttempts: poll.maxPollAttempts,
      },
    }
  );

  return {
    status: "generated",
    provider: "veo",
    model: media.model,
    asset_ref: `memory://video/${media.bytes.length}`,
    prompt_used: media.promptUsed,
    resolution: media.resolution,
    aspectRatio: media.aspectRatio,
    bytes: media.bytes,
    ...(media.sourceBytes?.length ? { sourceBytes: media.sourceBytes } : {}),
    mimeType: media.mimeType,
    ...(media.durationSeconds != null && media.durationSeconds > 0
      ? { durationSeconds: media.durationSeconds }
      : {}),
  };
}

export function defaultVideoProviderConfig(
  opts: { voiceDurationSeconds?: number } = {}
): VideoProviderConfig {
  const live = resolveVideoMode() === "live";
  const explicitProvider = process.env.MM_VIDEO_PROVIDER?.trim().toLowerCase();
  const voiceTarget = opts.voiceDurationSeconds;
  const preferredDuration =
    voiceTarget != null && voiceTarget > 0
      ? chooseSupportedVeoDuration(voiceTarget)
      : VEO_VIDEO_DURATION_DEFAULT;

  if (live && explicitProvider === "veo") {
    return {
      video_provider: "veo",
      video_model: resolveActiveVideoModel(process.env.MM_VIDEO_MODEL),
      resolution:
        process.env.MM_VIDEO_RESOLUTION?.trim() || VEO_VIDEO_RESOLUTION_DEFAULT,
      aspectRatio: VEO_VIDEO_ASPECT_RATIO_DEFAULT,
      durationSeconds: resolveDurationSeconds(preferredDuration),
    };
  }

  return {
    video_provider: explicitProvider || (live ? "" : "stub"),
    video_model: process.env.MM_VIDEO_MODEL?.trim()
      ? resolveActiveVideoModel(process.env.MM_VIDEO_MODEL)
      : live
        ? VEO_VIDEO_MODEL_DEFAULT
        : "stub-video-v1",
    resolution:
      process.env.MM_VIDEO_RESOLUTION?.trim() || VEO_VIDEO_RESOLUTION_DEFAULT,
    aspectRatio: VEO_VIDEO_ASPECT_RATIO_DEFAULT,
    durationSeconds: resolveDurationSeconds(preferredDuration),
  };
}
