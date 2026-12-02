import {
  buildWorkflowManifest,
  loadApiWorkflow,
  type PatchTarget,
  type PatchTargetKey,
  writeWorkflowManifest,
} from "./workflow-manifest";

/**
 * Build workflows/*.meta.json from an exported API graph.
 * Patch targets must be supplied explicitly — never guessed.
 */
export function generateH3WorkflowManifest(input: {
  patchTargets: Record<PatchTargetKey, PatchTarget>;
  comfyVersion?: string;
  cwd?: string;
}): string {
  const workflow = loadApiWorkflow(input.cwd);
  const manifest = buildWorkflowManifest({
    workflow,
    patchTargets: input.patchTargets,
    comfyVersion: input.comfyVersion,
  });
  return writeWorkflowManifest(manifest, input.cwd);
}
