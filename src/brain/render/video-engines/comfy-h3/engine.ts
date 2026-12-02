import type { GeneratedVideoMedia } from "../../generate-video";
import type {
  ClassifiedFailure,
  ClassifyContext,
  DurationPlan,
  EngineHealth,
  EngineJobState,
  EngineRuntimeInfo,
  EngineSubmitInput,
  EngineSubmitResult,
  VideoEngine,
} from "../contract";
import { classifyComfyProviderError, ComfyJobUnknownError } from "./classify-error";
import {
  fetchHistory,
  fetchQueue,
  fetchSystemStats,
  firstOutputFile,
  queueContainsPromptId,
  queuePrompt,
  uploadImage,
  viewFile,
  type ComfyClientDeps,
} from "./client";
import { normalizeH3Duration } from "./duration";
import { patchH3Workflow } from "./patch-workflow";
import { getPodStatus, type RunPodPodStatus } from "./pod-control";
import {
  loadApiWorkflow,
  loadWorkflowManifest,
} from "./workflow-manifest";

export type H3EngineDeps = ComfyClientDeps & {
  getPodStatus?: typeof getPodStatus;
  cwd?: string;
};

type JobContext = {
  submittedAt: string;
  duration: DurationPlan;
  prompt: string;
  runtime: EngineRuntimeInfo;
};

const jobContext = new Map<string, JobContext>();

function isVideoRenderLive(): boolean {
  return process.env.MM_VIDEO_RENDER?.trim().toLowerCase() === "live";
}

function runtimeFromStats(
  stats: Awaited<ReturnType<typeof fetchSystemStats>>,
  extras: Partial<EngineRuntimeInfo> = {}
): EngineRuntimeInfo {
  return {
    engine: "runpod-comfy",
    comfyVersion: stats.system?.comfyui_version,
    pythonVersion: stats.system?.python_version,
    torchVersion: stats.system?.pytorch_version,
    gpuSku: stats.devices?.[0]?.name,
    podId: process.env.RUNPOD_POD_ID?.trim() || undefined,
    ...extras,
  };
}

async function probePod(
  getStatus: typeof getPodStatus
): Promise<RunPodPodStatus | null> {
  if (!process.env.RUNPOD_API_KEY?.trim() || !process.env.RUNPOD_POD_ID?.trim()) {
    return null;
  }
  return getStatus();
}

export function createH3Engine(deps: H3EngineDeps = {}): VideoEngine {
  const podStatus = deps.getPodStatus ?? getPodStatus;

  return {
    id: "runpod-comfy",

    async healthCheck(): Promise<EngineHealth> {
      if (!isVideoRenderLive()) {
        return { ok: true, runtime: { engine: "runpod-comfy" } };
      }
      try {
        const pod = await probePod(podStatus);
        if (pod?.desired === "EXITED") {
          return {
            ok: false,
            code: "short_video.pod_stopped",
            message: "Pod is stopped. Start it in RunPod, then retry.",
            retryable: true,
          };
        }
        const stats = await fetchSystemStats(deps);
        let extras: Partial<EngineRuntimeInfo> = {};
        try {
          const manifest = loadWorkflowManifest(deps.cwd);
          extras = {
            workflowVersion: manifest.workflowVersion,
            fingerprint: manifest.fingerprint,
          };
        } catch {
          /* manifest checked at submit */
        }
        return { ok: true, runtime: runtimeFromStats(stats, extras) };
      } catch (err) {
        const classified = classifyComfyProviderError(err);
        return {
          ok: false,
          code: classified.code,
          message: classified.message,
          retryable: classified.retryable,
        };
      }
    },

    normalizeDuration(targetSeconds: number): DurationPlan {
      return normalizeH3Duration(targetSeconds);
    },

    async submit(input: EngineSubmitInput): Promise<EngineSubmitResult> {
      if (!isVideoRenderLive()) {
        return {
          kind: "completed",
          media: {
            status: "stubbed",
            provider: "runpod-comfy",
            model: "minimax-h3-i2v",
            asset_ref: "stub://video/scene-motion",
            prompt_used: input.prompt,
            resolution: "9:16",
            aspectRatio: "9:16",
          },
        };
      }
      const workflow = loadApiWorkflow(deps.cwd);
      const manifest = loadWorkflowManifest(deps.cwd);
      const stats = await fetchSystemStats(deps);
      const duration = normalizeH3Duration(input.voiceDurationSeconds ?? 8);
      const imageName = await uploadImage(
        {
          bytes: input.imageBytes,
          fileName: `${input.sceneId}.png`,
          mimeType: input.imageMimeType || "image/png",
        },
        deps
      );
      const patched = patchH3Workflow({
        workflow,
        manifest,
        imageFileName: imageName,
        prompt: input.prompt,
        duration,
        filenamePrefix: `marketmonth/${input.atomId}/${input.sceneId}`,
        liveComfyVersion: stats.system?.comfyui_version,
      });
      const jobId = await queuePrompt(patched, deps);
      const runtime = runtimeFromStats(stats, {
        workflowVersion: manifest.workflowVersion,
        fingerprint: manifest.fingerprint,
      });
      const submittedAt = new Date().toISOString();
      jobContext.set(jobId, {
        submittedAt,
        duration,
        prompt: input.prompt,
        runtime,
      });
      console.info(
        `[comfy-h3] submitted job=${jobId} comfy=${runtime.comfyVersion ?? "unknown"} workflow=${manifest.workflowVersion}`
      );
      return { kind: "accepted", jobId, runtime };
    },

    async getStatus(jobId: string): Promise<EngineJobState> {
      const history = await fetchHistory(jobId, deps);
      if (history) {
        const status = history.status?.status_str?.toLowerCase() ?? "";
        if (history.status?.completed === true || status === "success") {
          return { state: "succeeded" };
        }
        if (status === "error" || status === "failed") {
          return {
            state: "failed",
            error: new Error("ComfyUI reported this job failed"),
          };
        }
      }
      const queue = await fetchQueue(deps);
      const where = queueContainsPromptId(queue, jobId);
      if (where === "pending") return { state: "pending" };
      if (where === "running") return { state: "running" };
      if (history) return { state: "running" };
      return { state: "unknown" };
    },

    async getResult(jobId: string): Promise<GeneratedVideoMedia> {
      const history = await fetchHistory(jobId, deps);
      if (!history) {
        throw new ComfyJobUnknownError();
      }
      const file = firstOutputFile(history);
      if (!file?.filename) {
        throw new Error("ComfyUI finished without a video (empty history)");
      }
      const bytes = await viewFile(file, deps);
      const ctx = jobContext.get(jobId);
      const durationSeconds = ctx?.duration.requestedSeconds;
      const started = ctx ? Date.parse(ctx.submittedAt) : NaN;
      const wallMs = Number.isFinite(started) ? Date.now() - started : 0;
      console.info(
        `[comfy-h3] completed job=${jobId} bytes=${bytes.length} wallMs=${wallMs}`
      );
      return {
        status: "generated",
        provider: "runpod-comfy",
        model: ctx?.runtime.workflowVersion ?? "minimax-h3-i2v",
        asset_ref: `memory://video/${bytes.length}`,
        prompt_used: ctx?.prompt ?? "",
        resolution: "9:16",
        aspectRatio: "9:16",
        bytes,
        mimeType: "video/mp4",
        ...(durationSeconds != null ? { durationSeconds } : {}),
      };
    },

    classifyError(err: unknown, ctx: ClassifyContext): ClassifiedFailure {
      return classifyComfyProviderError(err, ctx);
    },
  };
}

export const h3Engine: VideoEngine = createH3Engine();

export function peekH3JobContext(jobId: string): JobContext | undefined {
  return jobContext.get(jobId);
}

export function clearH3JobContextForTests(): void {
  jobContext.clear();
}
