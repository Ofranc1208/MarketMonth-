import {
  pipelineTrace,
  type PipelineTraceStatus,
} from "@/brain/debug/pipeline-trace";

export type ShortAssetKind =
  | "image"
  | "voice"
  | "video"
  | "compose"
  | "assemble";

/** Lengths/IDs/codes only — never prompt bodies, URLs, or credentials. */
export function shortPipelineTrace(
  event: string,
  fields: Record<string, unknown> = {},
  status: PipelineTraceStatus = "ok"
): void {
  pipelineTrace(event, fields, status);
}

export function traceShortRenderStart(input: {
  atomId: string;
  atomRevision: number;
  sceneId: string;
  assetKind: ShortAssetKind;
  attempt?: number;
  sourceRevision?: string;
}): void {
  shortPipelineTrace("short.scene.render.start", {
    atomId: input.atomId,
    atomRevision: input.atomRevision,
    sceneId: input.sceneId,
    assetKind: input.assetKind,
    attempt: input.attempt,
    hasSourceRevision: Boolean(input.sourceRevision),
  });
}

export function traceShortRenderEnd(input: {
  atomId: string;
  atomRevision?: number;
  sceneId: string;
  assetKind: ShortAssetKind;
  outcome:
    | "succeeded"
    | "failed"
    | "stubbed"
    | "conflict_409"
    | "stale_cas"
    | "stale_revision";
  errorCode?: string;
  durationMs?: number;
  modelId?: string;
  provider?: string;
}): void {
  shortPipelineTrace(
    "short.scene.render.end",
    {
      atomId: input.atomId,
      atomRevision: input.atomRevision,
      sceneId: input.sceneId,
      assetKind: input.assetKind,
      outcome: input.outcome,
      errorCode: input.errorCode,
      durationMs: input.durationMs,
      modelId: input.modelId,
      provider: input.provider,
    },
    input.outcome === "succeeded" || input.outcome === "stubbed"
      ? "ok"
      : "fail"
  );
}

export function traceShortFullGeneratePlan(input: {
  sceneId: string;
  save: boolean;
  image: string;
  voice: string;
  veo: string;
  compose: string;
}): void {
  shortPipelineTrace("short.full_generate.plan", {
    sceneId: input.sceneId,
    save: input.save,
    image: input.image,
    voice: input.voice,
    veo: input.veo,
    compose: input.compose,
  });
}

export function traceShortAssetStale(input: {
  sceneId: string;
  assetKind: ShortAssetKind;
  triggerFields: string[];
  keptUrl: boolean;
}): void {
  shortPipelineTrace(
    "short.asset.stale",
    {
      sceneId: input.sceneId,
      assetKind: input.assetKind,
      triggerFields: input.triggerFields,
      keptUrl: input.keptUrl,
    },
    "warn"
  );
}

export function traceShortDurationResolve(input: {
  sceneId?: string;
  requestedSeconds?: number;
  supportedSeconds?: number;
  measuredSeconds?: number;
  source: "voice" | "veo" | "h3" | "compose_probe" | "env_override";
}): void {
  shortPipelineTrace("short.duration.resolve", input);
}

export function traceShortFfmpegResolve(input: {
  ok: boolean;
  source?: "env" | "ffmpeg-static" | "path";
  candidateCount: number;
  selectedExists: boolean;
}): void {
  shortPipelineTrace(
    "short.ffmpeg.resolve",
    {
      ok: input.ok,
      source: input.source,
      candidateCount: input.candidateCount,
      selectedExists: input.selectedExists,
    },
    input.ok ? "ok" : "fail"
  );
}

export function traceShortComposeHold(input: {
  sceneId?: string;
  motionDuration: number;
  voiceDuration: number;
  padSeconds: number;
  holdApplied: boolean;
}): void {
  shortPipelineTrace("short.compose.hold", input);
}
