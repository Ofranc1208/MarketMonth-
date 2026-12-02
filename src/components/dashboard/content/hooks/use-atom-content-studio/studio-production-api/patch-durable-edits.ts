import type {
  ContentProductionBundle,
  PrimaryCharacter,
} from "@/brain/content-studio";

import type { ScenePatch } from "../package-edit-helpers";

export type PatchBundleResult =
  | {
      ok: true;
      bundle: ContentProductionBundle;
      selectedSceneIdHint?: string;
    }
  | { ok: false; error: string };

export type ShortPatchBody = {
  atomId: string;
  edits?: {
    scenes?: Record<string, ScenePatch>;
    globalVisualStyle?: string;
    primaryCharacter?: PrimaryCharacter;
    imagePrompt?: string;
    voiceoverPrompt?: string;
    script?: string;
  };
  resetToGenerated?: boolean;
  resetSceneId?: string;
  resetCleanSlate?: boolean;
  sceneStructure?: {
    setCount?: number;
    addScene?: true;
    insertAfterSceneId?: string;
    removeSceneId?: string;
    clearSceneId?: string;
  };
  /** Optional CAS against the package generation the client last loaded. */
  expectedStudioGeneration?: number;
};

export async function patchShortDurableEdits(
  input: ShortPatchBody
): Promise<PatchBundleResult> {
  const res = await fetch("/api/brain/content/production", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      atomId: input.atomId,
      formatId: "youtube_short",
      ...(input.edits ? { edits: input.edits } : {}),
      ...(input.resetToGenerated ? { resetToGenerated: true } : {}),
      ...(input.resetSceneId ? { resetSceneId: input.resetSceneId } : {}),
      ...(input.resetCleanSlate ? { resetCleanSlate: true } : {}),
      ...(input.sceneStructure ? { sceneStructure: input.sceneStructure } : {}),
      ...(typeof input.expectedStudioGeneration === "number"
        ? { expectedStudioGeneration: input.expectedStudioGeneration }
        : {}),
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    bundle?: ContentProductionBundle;
    selectedSceneIdHint?: string;
  };
  if (!res.ok || !data.ok || !data.bundle) {
    return { ok: false, error: data.error ?? "Request failed" };
  }
  return {
    ok: true,
    bundle: data.bundle,
    selectedSceneIdHint: data.selectedSceneIdHint,
  };
}
