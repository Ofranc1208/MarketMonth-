/**
 * Inspect a completed Veo GenerateVideosResponse without logging media bytes.
 * SDK fields: generatedVideos, raiMediaFilteredCount, raiMediaFilteredReasons.
 */

import { createHash } from "node:crypto";

export const VEO_RAI_REASON_MAX_CHARS = 400;

export type VeoGeneratedVideoRef = {
  uri?: string;
  videoBytes?: string;
  mimeType?: string;
};

export type VeoGenerateInspection = {
  hasVideo: boolean;
  video: VeoGeneratedVideoRef | undefined;
  videoCount: number;
  raiMediaFilteredCount: number;
  raiMediaFilteredReasons: string[];
  hasRaiSignal: boolean;
};

export type VeoEmptyKind =
  | "audio_processing_failed"
  | "content_blocked"
  | "empty_generation";

export class VeoEmptyResultError extends Error {
  readonly kind: VeoEmptyKind;
  readonly providerReason: string;
  readonly raiMediaFilteredCount: number;
  readonly raiMediaFilteredReasons: string[];

  constructor(input: {
    kind: VeoEmptyKind;
    providerReason: string;
    raiMediaFilteredCount: number;
    raiMediaFilteredReasons: string[];
  }) {
    super(`Veo empty result: ${input.kind}`);
    this.name = "VeoEmptyResultError";
    this.kind = input.kind;
    this.providerReason = input.providerReason;
    this.raiMediaFilteredCount = input.raiMediaFilteredCount;
    this.raiMediaFilteredReasons = input.raiMediaFilteredReasons;
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function readReasons(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim().slice(0, VEO_RAI_REASON_MAX_CHARS));
}

function readVideo(value: unknown): VeoGeneratedVideoRef | undefined {
  const rec = asRecord(value);
  if (!rec) return undefined;
  const uri = typeof rec.uri === "string" ? rec.uri : undefined;
  const videoBytes = typeof rec.videoBytes === "string" ? rec.videoBytes : undefined;
  const mimeType = typeof rec.mimeType === "string" ? rec.mimeType : undefined;
  if (!uri && !videoBytes && !mimeType && Object.keys(rec).length === 0) {
    return undefined;
  }
  return { uri, videoBytes, mimeType };
}

function readBody(response: unknown): {
  videos: unknown;
  raiCount: unknown;
  raiReasons: unknown;
} {
  const root = asRecord(response) ?? {};
  const nested = asRecord(root.generateVideoResponse);
  const body = nested ?? root;
  return {
    videos: body.generatedVideos ?? body.videos,
    raiCount: body.raiMediaFilteredCount,
    raiReasons: body.raiMediaFilteredReasons,
  };
}

export function inspectVeoGenerateResponse(
  response: unknown
): VeoGenerateInspection {
  const { videos, raiCount, raiReasons } = readBody(response);
  const list = Array.isArray(videos) ? videos : [];
  const first = asRecord(list[0]);
  const video = readVideo(first?.video ?? first);
  const reasons = readReasons(raiReasons);
  const countRaw = typeof raiCount === "number" && Number.isFinite(raiCount) ? raiCount : 0;
  const count = Math.max(0, Math.floor(countRaw));
  const hasRaiSignal = count > 0 || reasons.length > 0;
  return {
    hasVideo: Boolean(video && (video.uri || video.videoBytes)),
    video,
    videoCount: list.length,
    raiMediaFilteredCount: count,
    raiMediaFilteredReasons: reasons,
    hasRaiSignal,
  };
}

/**
 * Phrase matching for audio vs celebrity/safety lives only here —
 * not on the operator-facing Error.message.
 */
export function resolveVeoEmptyKind(
  inspection: VeoGenerateInspection
): VeoEmptyKind {
  if (!inspection.hasRaiSignal) return "empty_generation";
  const blob = inspection.raiMediaFilteredReasons.join(" ").toLowerCase();
  if (
    blob.includes("audio for your prompt") ||
    blob.includes("issue with the audio") ||
    blob.includes("processing issues with the audio") ||
    (blob.includes("audio") && blob.includes("could not create your video"))
  ) {
    return "audio_processing_failed";
  }
  return "content_blocked";
}

export function veoEmptyGenerationError(
  inspection: VeoGenerateInspection
): VeoEmptyResultError {
  const kind = resolveVeoEmptyKind(inspection);
  const providerReason =
    inspection.raiMediaFilteredReasons.join("; ").slice(0, VEO_RAI_REASON_MAX_CHARS) ||
    (inspection.hasRaiSignal
      ? `raiMediaFilteredCount=${inspection.raiMediaFilteredCount}`
      : "Veo returned no generated video");
  return new VeoEmptyResultError({
    kind,
    providerReason,
    raiMediaFilteredCount: inspection.raiMediaFilteredCount,
    raiMediaFilteredReasons: inspection.raiMediaFilteredReasons,
  });
}

export function redactedVeoEmptyLog(inspection: VeoGenerateInspection): {
  videoCount: number;
  hasVideo: boolean;
  raiMediaFilteredCount: number;
  raiMediaFilteredReasons: string[];
  hasRaiSignal: boolean;
} {
  return {
    videoCount: inspection.videoCount,
    hasVideo: inspection.hasVideo,
    raiMediaFilteredCount: inspection.raiMediaFilteredCount,
    raiMediaFilteredReasons: inspection.raiMediaFilteredReasons,
    hasRaiSignal: inspection.hasRaiSignal,
  };
}

export function hashStillBytes(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function veoPromptDebugEnabled(): boolean {
  try {
    const v = process.env.MM_PIPELINE_TRACE?.trim();
    return v === "1" || v === "verbose" || v?.toLowerCase() === "true";
  } catch {
    return false;
  }
}

export type VeoRequestLogInput = {
  model: string;
  durationSeconds: number;
  aspectRatio: string;
  resolution: string;
  generateAudio?: boolean;
  imageMimeType: string;
  imageBytes: Buffer;
  prompt: string;
  elapsedMs: number;
};

/** No secrets, no image bytes, no API key. Prompt is hash or short preview. */
export function redactedVeoRequestLog(input: VeoRequestLogInput): {
  model: string;
  durationSeconds: number;
  aspectRatio: string;
  resolution: string;
  generateAudio: "omitted" | "true";
  stillMime: string;
  stillByteLength: number;
  stillSha256: string;
  promptHash: string;
  promptPreview?: string;
  elapsedMs: number;
} {
  const promptHash = createHash("sha256").update(input.prompt, "utf8").digest("hex");
  const debug = veoPromptDebugEnabled();
  let promptPreview: string | undefined;
  if (debug) {
    promptPreview = input.prompt;
  } else if (process.env.NODE_ENV === "development") {
    promptPreview = input.prompt.slice(0, 80);
  }
  return {
    model: input.model,
    durationSeconds: input.durationSeconds,
    aspectRatio: input.aspectRatio,
    resolution: input.resolution,
    generateAudio: input.generateAudio === true ? "true" : "omitted",
    stillMime: input.imageMimeType,
    stillByteLength: input.imageBytes.length,
    stillSha256: hashStillBytes(input.imageBytes),
    promptHash,
    ...(promptPreview != null ? { promptPreview } : {}),
    elapsedMs: input.elapsedMs,
  };
}
