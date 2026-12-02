import { VeoEmptyResultError } from "@/brain/render/adapters/veo-generate-response";
import { VeoDailyBudgetExceededError } from "@/brain/render/veo-submission-budget";
import { isMissingTableError } from "@/db/pg-errors";

/** Operator-facing copy when Veo rejects for quota / billing — not the raw Google JSON. */
export const VEO_QUOTA_OPERATOR_MESSAGE =
  "Veo quota exceeded on GEMINI_API_KEY — check plan/billing";

export const VEO_RATE_LIMIT_OPERATOR_MESSAGE =
  "Veo is busy (per-minute limit). Wait, then retry.";

export const SHORT_VIDEO_PROVIDER_RATE_LIMITED =
  "short_video.provider_rate_limited" as const;

export const SHORT_VIDEO_PROVIDER_QUOTA_EXCEEDED =
  "short_video.provider_quota_exceeded" as const;

export const SHORT_VIDEO_PROVIDER_FAILED =
  "short_video.provider_failed" as const;

export const SHORT_VIDEO_CONTENT_BLOCKED =
  "short_video.content_blocked" as const;

export const SHORT_VIDEO_EMPTY_GENERATION =
  "short_video.empty_generation" as const;

export const SHORT_VIDEO_AUDIO_PROCESSING_FAILED =
  "short_video.audio_processing_failed" as const;

export const VEO_AUDIO_PROCESSING_OPERATOR_MESSAGE =
  "Veo encountered an audio-processing issue. Google returned no video. You may retry this scene once.";

export const VEO_AUDIO_PROCESSING_RETRY_EXHAUSTED_MESSAGE =
  "Veo encountered an audio-processing issue again. Do not keep retrying this still and prompt.";

export const SHORT_VIDEO_DOWNLOAD_FAILED =
  "short_video.download_failed" as const;

export const SHORT_VIDEO_PROVIDER_TIMEOUT =
  "short_video.provider_timeout" as const;

export type VideoProviderFailureCode =
  | typeof SHORT_VIDEO_PROVIDER_RATE_LIMITED
  | typeof SHORT_VIDEO_PROVIDER_QUOTA_EXCEEDED
  | typeof SHORT_VIDEO_PROVIDER_FAILED
  | typeof SHORT_VIDEO_CONTENT_BLOCKED
  | typeof SHORT_VIDEO_EMPTY_GENERATION
  | typeof SHORT_VIDEO_AUDIO_PROCESSING_FAILED
  | typeof SHORT_VIDEO_DOWNLOAD_FAILED
  | typeof SHORT_VIDEO_PROVIDER_TIMEOUT;

export type ClassifyVideoFailureContext = {
  sourceRevision?: string;
  priorEmptyAttempts?: number;
  priorEmptyRevision?: string;
  priorAudioAttempts?: number;
  priorAudioRevision?: string;
};

/**
 * Google Veo 429 RESOURCE_EXHAUSTED (prepaid credits or RPM) arrives as a
 * JSON string on the Error. Do not treat missing-key config errors as quota.
 */
export function isVeoQuotaExhausted(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.includes("gemini_api_key is required")) return false;
  if (isVeoRateLimitedMessage(trimmed)) return false;
  if (lower.includes("perday") || lower.includes("per_day")) return true;
  if (lower.includes("quota_exceeded") && !lower.includes("rate_limit")) {
    return true;
  }
  if (lower.includes("exceeded your current quota")) return true;
  if (lower.includes("resource_exhausted") && lower.includes("quota")) {
    return true;
  }
  if (/"code"\s*:\s*429\b/.test(trimmed) && lower.includes("quota")) {
    return true;
  }
  return false;
}

export function isVeoRateLimitedMessage(message: string): boolean {
  const lower = message.toLowerCase();
  if (lower.includes("gemini_api_key is required")) return false;
  if (lower.includes("retryinfo") || lower.includes("retry_delay")) return true;
  if (lower.includes("retry-after") || lower.includes("retrydelay")) return true;
  if (lower.includes("rate_limit_exceeded")) return true;
  if (lower.includes("perminute") || lower.includes("per_minute")) return true;
  if (lower.includes("rate limit")) return true;
  return false;
}

export function isVeoContentBlockedMessage(message: string): boolean {
  const lower = message.toLowerCase();
  if (lower.includes("rai") && lower.includes("filter")) return true;
  if (lower.includes("safety") && (lower.includes("block") || lower.includes("filter"))) {
    return true;
  }
  if (lower.includes("content_blocked") || lower.includes("prohibited")) return true;
  if (lower.includes("image_safety") || lower.includes("video_safety")) return true;
  if (lower.includes("blocked by") && lower.includes("safety")) return true;
  return false;
}

export type ClassifiedVideoProviderFailure = {
  status: 422 | 429 | 502 | 504;
  code: VideoProviderFailureCode;
  message: string;
  retryable: boolean;
  providerReason: string;
  emptyGenerationAttempts?: number;
  audioProcessingAttempts?: number;
};

function withProviderReason(base: string, providerReason: string): string {
  const extra = providerReason.trim();
  if (!extra) return base.slice(0, 500);
  return `${base} ${extra}`.slice(0, 500);
}

function classifyEmptyGeneration(
  providerReason: string,
  context: ClassifyVideoFailureContext
): ClassifiedVideoProviderFailure {
  const sameRevision =
    Boolean(context.sourceRevision) &&
    context.priorEmptyRevision === context.sourceRevision;
  const prior = sameRevision ? (context.priorEmptyAttempts ?? 0) : 0;
  const attempts = prior + 1;
  const retryable = attempts <= 1;
  return {
    status: 422,
    code: SHORT_VIDEO_EMPTY_GENERATION,
    message: retryable
      ? "Veo returned no video. You can retry once with the same still and prompt."
      : "Veo returned no video twice for this still and prompt. Change the plate or motion prompt before retrying.",
    retryable,
    providerReason,
    emptyGenerationAttempts: attempts,
  };
}

function classifyAudioProcessingFailed(
  providerReason: string,
  context: ClassifyVideoFailureContext
): ClassifiedVideoProviderFailure {
  const sameRevision =
    Boolean(context.sourceRevision) &&
    context.priorAudioRevision === context.sourceRevision;
  const prior = sameRevision ? (context.priorAudioAttempts ?? 0) : 0;
  const attempts = prior + 1;
  const retryable = attempts <= 1;
  const base = retryable
    ? VEO_AUDIO_PROCESSING_OPERATOR_MESSAGE
    : VEO_AUDIO_PROCESSING_RETRY_EXHAUSTED_MESSAGE;
  return {
    status: 422,
    code: SHORT_VIDEO_AUDIO_PROCESSING_FAILED,
    message: withProviderReason(base, providerReason),
    retryable,
    providerReason: providerReason.slice(0, 400),
    audioProcessingAttempts: attempts,
  };
}

export function classifyVideoProviderFailure(
  err: unknown,
  context: ClassifyVideoFailureContext = {}
): ClassifiedVideoProviderFailure {
  const raw =
    err instanceof Error ? err.message.slice(0, 400) : "Video generation failed";
  const providerReason = raw;

  if (err instanceof VeoDailyBudgetExceededError) {
    return {
      status: 429,
      code: SHORT_VIDEO_PROVIDER_QUOTA_EXCEEDED,
      message: err.message,
      retryable: false,
      providerReason: err.message,
    };
  }

  if (
    isMissingTableError(err) ||
    /veo_submissions_daily/i.test(raw)
  ) {
    return {
      status: 429,
      code: SHORT_VIDEO_PROVIDER_QUOTA_EXCEEDED,
      message: "Veo daily submission budget store is unavailable",
      retryable: false,
      providerReason,
    };
  }

  if (err instanceof VeoEmptyResultError) {
    if (err.kind === "audio_processing_failed") {
      return classifyAudioProcessingFailed(err.providerReason, context);
    }
    if (err.kind === "content_blocked") {
      return {
        status: 422,
        code: SHORT_VIDEO_CONTENT_BLOCKED,
        message:
          "Veo blocked this still or prompt (safety). Change the plate or motion prompt.",
        retryable: false,
        providerReason: err.providerReason.slice(0, 400),
      };
    }
    return classifyEmptyGeneration(err.providerReason, context);
  }

  if (isVeoContentBlockedMessage(raw)) {
    return {
      status: 422,
      code: SHORT_VIDEO_CONTENT_BLOCKED,
      message: "Veo blocked this still or prompt (safety). Change the plate or motion prompt.",
      retryable: false,
      providerReason,
    };
  }

  if (raw.includes("Veo returned no generated video")) {
    return classifyEmptyGeneration(providerReason, context);
  }

  if (raw.includes("timed out after")) {
    return {
      status: 504,
      code: SHORT_VIDEO_PROVIDER_TIMEOUT,
      message: raw,
      retryable: true,
      providerReason,
    };
  }

  if (raw.includes("Veo video download failed")) {
    return {
      status: 502,
      code: SHORT_VIDEO_DOWNLOAD_FAILED,
      message: raw,
      retryable: true,
      providerReason,
    };
  }

  if (isVeoRateLimitedMessage(raw)) {
    return {
      status: 429,
      code: SHORT_VIDEO_PROVIDER_RATE_LIMITED,
      message: VEO_RATE_LIMIT_OPERATOR_MESSAGE,
      retryable: true,
      providerReason,
    };
  }

  if (isVeoQuotaExhausted(raw)) {
    return {
      status: 429,
      code: SHORT_VIDEO_PROVIDER_QUOTA_EXCEEDED,
      message: VEO_QUOTA_OPERATOR_MESSAGE,
      retryable: false,
      providerReason,
    };
  }

  return {
    status: 502,
    code: SHORT_VIDEO_PROVIDER_FAILED,
    message: raw,
    retryable: true,
    providerReason,
  };
}
