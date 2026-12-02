import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type PatchTargetKey =
  | "firstFrame"
  | "prompt"
  | "duration"
  | "filenamePrefix";

export type PatchTarget = {
  nodeId: string;
  classType: string;
  inputKey: string;
};

export type WorkflowManifest = {
  workflowVersion: string;
  comfyVersion?: string;
  patchTargets: Record<PatchTargetKey, PatchTarget>;
  fingerprint: string;
};

export type ComfyApiNode = {
  class_type?: string;
  inputs?: Record<string, unknown>;
};

export type ComfyApiWorkflow = Record<string, ComfyApiNode>;

export class ComfyWorkflowIncompatibleError extends Error {
  readonly field: string;

  constructor(field: string, message: string) {
    super(message);
    this.name = "ComfyWorkflowIncompatibleError";
    this.field = field;
  }
}

const PATCH_KEYS: PatchTargetKey[] = [
  "firstFrame",
  "prompt",
  "duration",
  "filenamePrefix",
];

const FINGERPRINT_INPUT_KEYS = [
  "ckpt_name",
  "unet_name",
  "model_name",
  "vae_name",
  "clip_name",
  "lora_name",
  "sampler_name",
  "scheduler",
  "steps",
  "cfg",
  "denoise",
  "attention",
  "sage_attention",
] as const;

export function resolveWorkflowBasename(): string {
  const raw = process.env.MM_COMFY_WORKFLOW?.trim() || "minimax-h3-i2v";
  return raw.replace(/\.json$/i, "");
}

export function resolveWorkflowPaths(cwd: string = process.cwd()): {
  apiJson: string;
  metaJson: string;
} {
  const base = resolveWorkflowBasename();
  const dir = path.join(cwd, "workflows");
  return {
    apiJson: path.join(dir, `${base}-api.json`),
    metaJson: path.join(dir, `${base}-api.meta.json`),
  };
}

export function isApiFormatWorkflow(raw: unknown): raw is ComfyApiWorkflow {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const record = raw as Record<string, unknown>;
  if ("last_node_id" in record && "nodes" in record) return false;
  const nodes = Object.values(record).filter(
    (v) => v && typeof v === "object" && !Array.isArray(v)
  );
  return nodes.some(
    (n) => typeof (n as ComfyApiNode).class_type === "string"
  );
}

export function computeWorkflowFingerprint(workflow: ComfyApiWorkflow): string {
  const surface: Record<string, unknown> = {};
  const nodeIds = Object.keys(workflow).sort();
  surface.nodeIds = nodeIds;
  surface.classTypes = nodeIds.map((id) => workflow[id]?.class_type ?? "");
  const pinnedInputs: Record<string, unknown> = {};
  for (const id of nodeIds) {
    const inputs = workflow[id]?.inputs ?? {};
    const kept: Record<string, unknown> = {};
    for (const key of FINGERPRINT_INPUT_KEYS) {
      if (key in inputs) kept[key] = inputs[key];
    }
    if (Object.keys(kept).length > 0) pinnedInputs[id] = kept;
  }
  surface.pinnedInputs = pinnedInputs;
  return createHash("sha256").update(JSON.stringify(surface)).digest("hex");
}

export function loadApiWorkflow(cwd?: string): ComfyApiWorkflow {
  const { apiJson } = resolveWorkflowPaths(cwd);
  if (!existsSync(apiJson)) {
    throw new ComfyWorkflowIncompatibleError(
      "apiJson",
      `Missing API-format workflow at ${apiJson}. Export from ComfyUI (File → Export Workflow API).`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(apiJson, "utf8"));
  } catch {
    throw new ComfyWorkflowIncompatibleError(
      "apiJson",
      `Workflow at ${apiJson} is not valid JSON`
    );
  }
  if (!isApiFormatWorkflow(parsed)) {
    throw new ComfyWorkflowIncompatibleError(
      "apiJson",
      `Workflow at ${apiJson} is UI format, not API format (no class_type keys)`
    );
  }
  return parsed;
}

export function loadWorkflowManifest(cwd?: string): WorkflowManifest {
  const { metaJson } = resolveWorkflowPaths(cwd);
  if (!existsSync(metaJson)) {
    throw new ComfyWorkflowIncompatibleError(
      "metaJson",
      `Missing workflow manifest at ${metaJson}. Generate it from the exported API JSON.`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(metaJson, "utf8"));
  } catch {
    throw new ComfyWorkflowIncompatibleError(
      "metaJson",
      `Manifest at ${metaJson} is not valid JSON`
    );
  }
  return parsed as WorkflowManifest;
}

export function assertWorkflowCompatible(
  workflow: ComfyApiWorkflow,
  manifest: WorkflowManifest,
  liveComfyVersion?: string
): void {
  const liveFingerprint = computeWorkflowFingerprint(workflow);
  if (liveFingerprint !== manifest.fingerprint) {
    throw new ComfyWorkflowIncompatibleError(
      "fingerprint",
      `COMFY_WORKFLOW_INCOMPATIBLE: graph fingerprint drifted (expected ${manifest.fingerprint.slice(0, 12)}…, got ${liveFingerprint.slice(0, 12)}…). Re-export the H3 graph and regenerate the manifest.`
    );
  }
  for (const key of PATCH_KEYS) {
    const target = manifest.patchTargets[key];
    if (!target) {
      throw new ComfyWorkflowIncompatibleError(
        key,
        `COMFY_WORKFLOW_INCOMPATIBLE: missing patch target ${key}`
      );
    }
    const node = workflow[target.nodeId];
    if (!node) {
      throw new ComfyWorkflowIncompatibleError(
        key,
        `COMFY_WORKFLOW_INCOMPATIBLE: node ${target.nodeId} (${key}) is gone`
      );
    }
    if (node.class_type !== target.classType) {
      throw new ComfyWorkflowIncompatibleError(
        key,
        `COMFY_WORKFLOW_INCOMPATIBLE: node ${target.nodeId} class_type is ${node.class_type}, expected ${target.classType}`
      );
    }
    if (!node.inputs || !(target.inputKey in node.inputs)) {
      throw new ComfyWorkflowIncompatibleError(
        key,
        `COMFY_WORKFLOW_INCOMPATIBLE: node ${target.nodeId} is missing input ${target.inputKey}`
      );
    }
  }
  if (
    manifest.comfyVersion &&
    liveComfyVersion &&
    liveComfyVersion !== manifest.comfyVersion
  ) {
    throw new ComfyWorkflowIncompatibleError(
      "comfyVersion",
      `COMFY_WORKFLOW_INCOMPATIBLE: ComfyUI is ${liveComfyVersion}, manifest recorded ${manifest.comfyVersion}`
    );
  }
}

/**
 * Build a manifest from an API workflow + recorded patch targets.
 * Used once the owner exports the graph; tests pass targets explicitly.
 */
export function buildWorkflowManifest(input: {
  workflow: ComfyApiWorkflow;
  patchTargets: Record<PatchTargetKey, PatchTarget>;
  comfyVersion?: string;
  workflowVersion?: string;
}): WorkflowManifest {
  return {
    workflowVersion: input.workflowVersion ?? `${resolveWorkflowBasename()}@1`,
    comfyVersion: input.comfyVersion,
    patchTargets: input.patchTargets,
    fingerprint: computeWorkflowFingerprint(input.workflow),
  };
}

export function writeWorkflowManifest(
  manifest: WorkflowManifest,
  cwd?: string
): string {
  const { metaJson } = resolveWorkflowPaths(cwd);
  writeFileSync(metaJson, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return metaJson;
}
