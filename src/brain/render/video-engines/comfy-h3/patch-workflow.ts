import type { DurationPlan } from "../contract";
import {
  assertWorkflowCompatible,
  type ComfyApiWorkflow,
  type WorkflowManifest,
} from "./workflow-manifest";

export type PatchWorkflowInput = {
  workflow: ComfyApiWorkflow;
  manifest: WorkflowManifest;
  imageFileName: string;
  prompt: string;
  duration: DurationPlan;
  filenamePrefix: string;
  liveComfyVersion?: string;
};

function cloneWorkflow(workflow: ComfyApiWorkflow): ComfyApiWorkflow {
  return JSON.parse(JSON.stringify(workflow)) as ComfyApiWorkflow;
}

/**
 * Fail-closed patch: validate fingerprint + four targets, then write only
 * first frame, motion prompt, duration/length, and filename prefix.
 */
export function patchH3Workflow(input: PatchWorkflowInput): ComfyApiWorkflow {
  assertWorkflowCompatible(
    input.workflow,
    input.manifest,
    input.liveComfyVersion
  );
  const next = cloneWorkflow(input.workflow);
  const { firstFrame, prompt, duration, filenamePrefix } =
    input.manifest.patchTargets;

  const imageNode = next[firstFrame.nodeId]!;
  imageNode.inputs![firstFrame.inputKey] = input.imageFileName;

  const promptNode = next[prompt.nodeId]!;
  promptNode.inputs![prompt.inputKey] = input.prompt;

  const durationNode = next[duration.nodeId]!;
  const durationKey = duration.inputKey.toLowerCase();
  durationNode.inputs![duration.inputKey] =
    durationKey.includes("frame") || durationKey.includes("length")
      ? (input.duration.frames ?? input.duration.requestedSeconds)
      : input.duration.requestedSeconds;

  const prefixNode = next[filenamePrefix.nodeId]!;
  prefixNode.inputs![filenamePrefix.inputKey] = input.filenamePrefix;

  return next;
}
