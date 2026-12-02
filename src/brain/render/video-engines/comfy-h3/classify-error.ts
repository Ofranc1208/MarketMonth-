import type { ClassifiedFailure, ClassifyContext } from "../contract";
import { ComfyClientError } from "./client";
import { RunPodControlError } from "./pod-control";
import { ComfyWorkflowIncompatibleError } from "./workflow-manifest";

export const SHORT_VIDEO_POD_STOPPED = "short_video.pod_stopped" as const;
export const SHORT_VIDEO_TUNNEL_DOWN = "short_video.tunnel_down" as const;
export const SHORT_VIDEO_COMFY_UNREACHABLE =
  "short_video.comfy_unreachable" as const;
export const SHORT_VIDEO_WORKFLOW_INCOMPATIBLE =
  "short_video.comfy_workflow_incompatible" as const;
export const SHORT_VIDEO_COMFY_OOM = "short_video.comfy_oom" as const;
export const SHORT_VIDEO_COMFY_EMPTY = "short_video.comfy_empty_output" as const;
export const SHORT_VIDEO_COMFY_FAILED = "short_video.comfy_failed" as const;
export const SHORT_VIDEO_JOB_UNKNOWN = "short_video.job_unknown" as const;

export class ComfyJobUnknownError extends Error {
  constructor() {
    super("ComfyUI no longer knows this job. Retry to submit again.");
    this.name = "ComfyJobUnknownError";
  }
}

function rawMessage(err: unknown): string {
  return err instanceof Error ? err.message.slice(0, 400) : "Video generation failed";
}

export function classifyComfyProviderError(
  err: unknown,
  _ctx: ClassifyContext = {}
): ClassifiedFailure {
  const providerReason = rawMessage(err);

  if (err instanceof ComfyWorkflowIncompatibleError) {
    return {
      status: 422,
      code: SHORT_VIDEO_WORKFLOW_INCOMPATIBLE,
      message: err.message,
      retryable: false,
      providerReason,
    };
  }

  if (err instanceof ComfyJobUnknownError) {
    return {
      status: 502,
      code: SHORT_VIDEO_JOB_UNKNOWN,
      message: err.message,
      retryable: true,
      providerReason,
    };
  }

  if (err instanceof RunPodControlError) {
    if (err.code === "short_video.runpod_start_failed") {
      return {
        status: 503,
        code: err.code,
        message: "GPU unavailable — try again.",
        retryable: true,
        providerReason,
      };
    }
    return {
      status: 502,
      code: err.code,
      message: err.message,
      retryable: err.retryable,
      providerReason,
    };
  }

  if (err instanceof ComfyClientError) {
    if (err.code === "short_video.tunnel_down") {
      return {
        status: 503,
        code: SHORT_VIDEO_TUNNEL_DOWN,
        message: err.message,
        retryable: true,
        providerReason,
      };
    }
    if (err.code === "short_video.comfy_unreachable") {
      return {
        status: 503,
        code: SHORT_VIDEO_COMFY_UNREACHABLE,
        message: err.message,
        retryable: true,
        providerReason,
      };
    }
    return {
      status: 502,
      code: err.code,
      message: err.message,
      retryable: err.retryable,
      providerReason,
    };
  }

  const lower = providerReason.toLowerCase();
  if (lower.includes("out of memory") || lower.includes("cuda oom")) {
    return {
      status: 502,
      code: SHORT_VIDEO_COMFY_OOM,
      message: "MiniMax H3 ran out of GPU memory. Stop other jobs, then retry.",
      retryable: true,
      providerReason,
    };
  }
  if (lower.includes("pod is stopped") || lower.includes("exited")) {
    return {
      status: 503,
      code: SHORT_VIDEO_POD_STOPPED,
      message: "Pod is stopped. Start it in RunPod, then retry.",
      retryable: true,
      providerReason,
    };
  }
  if (lower.includes("no output") || lower.includes("empty history")) {
    return {
      status: 502,
      code: SHORT_VIDEO_COMFY_EMPTY,
      message: "ComfyUI finished without a video. Check the H3 graph and retry.",
      retryable: true,
      providerReason,
    };
  }

  return {
    status: 502,
    code: SHORT_VIDEO_COMFY_FAILED,
    message: providerReason,
    retryable: true,
    providerReason,
  };
}
