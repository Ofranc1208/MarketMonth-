import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";

import { tryResolveManagedMediaAbsolutePath } from "../../adapters/local-media-storage";
import type { EngineRuntimeInfo } from "../contract";
import type { DurationPlan } from "../contract";

export type H3ProvenanceRecord = {
  engine: "runpod-comfy";
  engineVersion: string;
  workflowVersion?: string;
  fingerprint?: string;
  comfyVersion?: string;
  pythonVersion?: string;
  torchVersion?: string;
  modelFiles: Array<{ filename: string; sha256?: string; role?: string }>;
  attentionFlags?: string;
  seed?: number;
  steps?: number;
  sampler?: string;
  scheduler?: string;
  cfg?: number;
  resolution?: string;
  frames?: number;
  fps?: number;
  requestedSeconds?: number;
  actualSeconds?: number;
  gpuSku?: string;
  podId?: string;
  promptUsed: string;
  sourceStill: { path?: string; sha256: string };
  jobId: string;
  submittedAt: string;
  completedAt: string;
  wallTimeMs: number;
  outputPath?: string;
};

export function hashBytes(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function buildH3Provenance(input: {
  runtime: EngineRuntimeInfo;
  duration: DurationPlan;
  promptUsed: string;
  imageBytes: Buffer;
  sourceStillUrl?: string;
  jobId: string;
  submittedAt: string;
  completedAt: string;
  wallTimeMs: number;
  outputPath?: string;
  modelFiles?: H3ProvenanceRecord["modelFiles"];
}): H3ProvenanceRecord {
  return {
    engine: "runpod-comfy",
    engineVersion: "1",
    workflowVersion: input.runtime.workflowVersion,
    fingerprint: input.runtime.fingerprint,
    comfyVersion: input.runtime.comfyVersion,
    pythonVersion: input.runtime.pythonVersion,
    torchVersion: input.runtime.torchVersion,
    modelFiles: input.modelFiles ?? [],
    requestedSeconds: input.duration.requestedSeconds,
    frames: input.duration.frames,
    fps: input.duration.frames ? 24 : undefined,
    gpuSku: input.runtime.gpuSku,
    podId: input.runtime.podId,
    promptUsed: input.promptUsed,
    sourceStill: {
      path: input.sourceStillUrl,
      sha256: hashBytes(input.imageBytes),
    },
    jobId: input.jobId,
    submittedAt: input.submittedAt,
    completedAt: input.completedAt,
    wallTimeMs: input.wallTimeMs,
    outputPath: input.outputPath,
  };
}

/** Write `<clip>.manifest.json` beside a stored MP4. */
export function writeProvenanceSidecar(
  stored: { storageFileId?: string; assetUrl?: string; filePath?: string },
  record: H3ProvenanceRecord
): string | null {
  const abs =
    (stored.filePath && path.isAbsolute(stored.filePath)
      ? stored.filePath
      : null) ??
    tryResolveManagedMediaAbsolutePath(
      stored.assetUrl ?? stored.storageFileId ?? ""
    );
  if (!abs) return null;
  const sidecar = abs.replace(/\.mp4$/i, "") + ".manifest.json";
  writeFileSync(sidecar, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return sidecar;
}
