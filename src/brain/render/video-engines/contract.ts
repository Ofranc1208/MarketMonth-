import type { GeneratedVideoMedia } from "../generate-video";

/** Allowlisted motion engines. Adding Wan is a third id + folder. */
export const VIDEO_ENGINE_IDS = ["veo", "runpod-comfy"] as const;
export type VideoEngineId = (typeof VIDEO_ENGINE_IDS)[number];

export function isVideoEngineId(value: string): value is VideoEngineId {
  return (VIDEO_ENGINE_IDS as readonly string[]).includes(value);
}

export function parseVideoEngineId(
  raw: string | null | undefined
): VideoEngineId | null {
  const id = raw?.trim().toLowerCase() ?? "";
  return isVideoEngineId(id) ? id : null;
}

export type EngineRuntimeInfo = {
  engine: VideoEngineId;
  comfyVersion?: string;
  pythonVersion?: string;
  torchVersion?: string;
  gpuSku?: string;
  podId?: string;
  workflowVersion?: string;
  fingerprint?: string;
};

export type EngineHealth =
  | { ok: true; runtime: EngineRuntimeInfo }
  | { ok: false; code: string; message: string; retryable: boolean };

export type DurationPlan = {
  /** What we asked the engine for, in seconds. */
  requestedSeconds: number;
  frames?: number;
  note?: string;
};

export type EngineSubmitInput = {
  prompt: string;
  imageBytes: Buffer;
  imageMimeType: string;
  atomId: string;
  sceneId: string;
  voiceDurationSeconds?: number;
  sourceStillUrl?: string;
};

export type EngineSubmitResult =
  | { kind: "accepted"; jobId: string; runtime: EngineRuntimeInfo }
  | { kind: "completed"; media: GeneratedVideoMedia };

export type EngineJobState =
  | { state: "pending" | "running" }
  | { state: "succeeded" }
  | { state: "failed"; error: unknown }
  | { state: "unknown" };

export type ClassifyContext = {
  sourceRevision?: string;
  priorEmptyAttempts?: number;
  priorEmptyRevision?: string;
  priorAudioAttempts?: number;
  priorAudioRevision?: string;
};

export type ClassifiedFailure = {
  status: 422 | 429 | 502 | 503 | 504;
  code: string;
  message: string;
  retryable: boolean;
  providerReason: string;
  emptyGenerationAttempts?: number;
  audioProcessingAttempts?: number;
};

export type VideoEngine = {
  id: VideoEngineId;
  healthCheck(): Promise<EngineHealth>;
  normalizeDuration(targetSeconds: number): DurationPlan;
  submit(input: EngineSubmitInput): Promise<EngineSubmitResult>;
  getStatus(jobId: string): Promise<EngineJobState>;
  getResult(jobId: string): Promise<GeneratedVideoMedia>;
  classifyError(err: unknown, ctx: ClassifyContext): ClassifiedFailure;
};
