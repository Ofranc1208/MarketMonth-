import { createHash } from "node:crypto";

/** Provider-neutral still exclusions (no model-specific syntax). */
export const SHORT_IMAGE_PROMPT_EXCLUSIONS = [
  "no watermarks",
  "no logos unless already in the brief",
  "no unreadable tiny text",
  "no collage grids",
] as const;

const ASPECT_REQUIREMENT = "Vertical 9:16 frame.";

export type EffectiveImageCharacterConstraints = {
  identityPrompt?: string;
  continuityPrompt?: string;
};

/**
 * Pure helper: Global Visual Style + character constraints (once) + scene
 * visualPrompt (+ aspect / exclusions). Preserves the full scene prompt;
 * never truncates.
 */
export function composeEffectiveImagePrompt(
  globalVisualStyle: string | undefined,
  sceneVisualPrompt: string,
  character?: EffectiveImageCharacterConstraints
): string {
  const parts: string[] = [];
  const global = globalVisualStyle?.trim() ?? "";
  if (global) parts.push(global);

  const identity = character?.identityPrompt?.trim() ?? "";
  if (identity) parts.push(identity);

  const continuity = character?.continuityPrompt?.trim() ?? "";
  if (continuity) parts.push(continuity);

  const scene = sceneVisualPrompt.trim();
  if (scene) parts.push(scene);

  return parts.join("\n\n");
}

/**
 * Full Short still prompt used for render input (Phase 4A+).
 */
export function composeShortSceneEffectiveImagePrompt(
  globalVisualStyle: string | undefined,
  sceneVisualPrompt: string,
  character?: EffectiveImageCharacterConstraints
): string {
  const core = composeEffectiveImagePrompt(
    globalVisualStyle,
    sceneVisualPrompt,
    character
  );
  if (!core.trim()) return "";

  const exclusionLine = `Avoid: ${SHORT_IMAGE_PROMPT_EXCLUSIONS.join("; ")}.`;
  const parts = [core, ASPECT_REQUIREMENT, exclusionLine];
  return parts.join("\n\n");
}

/** Deterministic hash of the effective prompt (hex sha256). */
export function hashEffectiveImagePrompt(effectivePrompt: string): string {
  return createHash("sha256").update(effectivePrompt, "utf8").digest("hex");
}

/**
 * Deterministic scene content revision for stale-result protection.
 * Based on durable visualPrompt + assetType + whether the scene carries the
 * recurring character (not narration/OST).
 */
export function hashSceneRenderSource(input: {
  visualPrompt: string;
  assetType: string;
  characterLinked?: boolean;
}): string {
  const payload = JSON.stringify({
    visualPrompt: input.visualPrompt,
    assetType: input.assetType,
    characterLinked: input.characterLinked === true,
  });
  return createHash("sha256").update(payload, "utf8").digest("hex");
}
