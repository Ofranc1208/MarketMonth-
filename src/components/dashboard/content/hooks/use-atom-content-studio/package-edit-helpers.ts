import type {
  ContentFormatPackage,
  PrimaryCharacter,
  SceneCard,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio";

import {
  EMPTY_CHARACTER,
  EMPTY_SCENE,
  type FormatEdits,
  type PrimaryCharacterDraft,
  type SceneAssetType,
  type SceneEditFields,
} from "./types";

export function isShortPackage(
  pkg: ContentFormatPackage
): pkg is YouTubeShortFormatPackage {
  return pkg.formatId === "youtube_short";
}

export function resolveGlobalVisualStyle(
  pkg: ContentFormatPackage
): string {
  if (!isShortPackage(pkg)) return "";
  return (
    pkg.durableEdits?.globalVisualStyle ??
    pkg.generatedBaseline?.globalVisualStyle ??
    pkg.globalVisualStyle ??
    ""
  );
}

export function characterToDraft(
  character: PrimaryCharacter | undefined
): PrimaryCharacterDraft {
  if (!character) return { ...EMPTY_CHARACTER };
  return {
    id: character.id,
    name: character.name,
    identityPrompt: character.identityPrompt,
    continuityPrompt: character.continuityPrompt,
    referenceImageUrl: character.referenceImageUrl ?? "",
    referenceAssetRef: character.referenceAssetRef ?? "",
    status: character.status,
    updatedAt: character.updatedAt ?? "",
  };
}

export function resolvePrimaryCharacter(
  pkg: ContentFormatPackage
): PrimaryCharacterDraft {
  if (!isShortPackage(pkg)) return { ...EMPTY_CHARACTER };
  const resolved =
    pkg.durableEdits?.primaryCharacter ??
    pkg.generatedBaseline?.primaryCharacter ??
    pkg.primaryCharacter;
  return characterToDraft(resolved);
}

export function draftToPrimaryCharacter(
  draft: PrimaryCharacterDraft
): PrimaryCharacter | undefined {
  if (!draft.id.trim() && !draft.identityPrompt.trim() && !draft.name.trim()) {
    return undefined;
  }
  return {
    id: draft.id.trim(),
    name: draft.name,
    identityPrompt: draft.identityPrompt,
    continuityPrompt: draft.continuityPrompt,
    ...(draft.referenceImageUrl.trim()
      ? { referenceImageUrl: draft.referenceImageUrl.trim() }
      : {}),
    ...(draft.referenceAssetRef.trim()
      ? { referenceAssetRef: draft.referenceAssetRef.trim() }
      : {}),
    status: draft.status,
    ...(draft.updatedAt.trim() ? { updatedAt: draft.updatedAt.trim() } : {}),
  };
}

/** A CHARACTER block parsed out of a pasted scene prompt. */
export type CharacterHint = {
  name?: string;
  identityPrompt?: string;
  continuityPrompt?: string;
};

/** Character profiles need an id before scenes can link to them. */
export function ensureCharacterId(
  draft: PrimaryCharacterDraft
): PrimaryCharacterDraft {
  if (draft.id.trim()) return draft;
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    ""
  );
  return { ...draft, id: `chr_${hex}` };
}

/** No WHO defined yet — a pasted CHARACTER block may seed the profile. */
export function characterDraftIsEmpty(draft: PrimaryCharacterDraft): boolean {
  return (
    !draft.name.trim() &&
    !draft.identityPrompt.trim() &&
    !draft.continuityPrompt.trim()
  );
}

/** Applies a pasted CHARACTER block without wiping id / reference fields. */
export function mergeCharacterHint(
  prior: PrimaryCharacterDraft,
  hint: CharacterHint | undefined
): PrimaryCharacterDraft {
  if (!hint) return prior;
  return {
    ...prior,
    ...(hint.name != null ? { name: hint.name } : {}),
    ...(hint.identityPrompt != null
      ? { identityPrompt: hint.identityPrompt }
      : {}),
    ...(hint.continuityPrompt != null
      ? { continuityPrompt: hint.continuityPrompt }
      : {}),
  };
}

/**
 * True when a pasted CHARACTER block would rewrite an existing profile. Such a
 * rewrite marks every scene's assets stale, so it needs the user's consent.
 */
export function characterHintConflicts(
  prior: PrimaryCharacterDraft,
  hint: CharacterHint | undefined
): boolean {
  if (!hint) return false;
  const differs = (next: string | undefined, current: string) =>
    next != null && next.trim() !== current.trim();
  return (
    differs(hint.name, prior.name) ||
    differs(hint.identityPrompt, prior.identityPrompt) ||
    differs(hint.continuityPrompt, prior.continuityPrompt)
  );
}

export function primaryCharacterChanged(
  local: PrimaryCharacterDraft,
  pkg: ContentFormatPackage
): boolean {
  const base = resolvePrimaryCharacter(pkg);
  return (
    local.id !== base.id ||
    local.name !== base.name ||
    local.identityPrompt !== base.identityPrompt ||
    local.continuityPrompt !== base.continuityPrompt ||
    local.referenceImageUrl !== base.referenceImageUrl ||
    local.referenceAssetRef !== base.referenceAssetRef ||
    local.status !== base.status
  );
}

export function editsFromPackage(pkg: ContentFormatPackage): FormatEdits {
  return {
    imagePrompt: pkg.imagePrompt,
    voiceoverPrompt: pkg.voiceoverPrompt,
    script: pkg.script,
    globalVisualStyle: resolveGlobalVisualStyle(pkg),
    primaryCharacter: resolvePrimaryCharacter(pkg),
  };
}

export function baselineEditsFromPackage(pkg: ContentFormatPackage): FormatEdits {
  if (isShortPackage(pkg) && pkg.generatedBaseline) {
    return {
      imagePrompt: pkg.generatedBaseline.imagePrompt,
      voiceoverPrompt: pkg.generatedBaseline.voiceoverPrompt,
      script: pkg.generatedBaseline.script,
      globalVisualStyle: pkg.generatedBaseline.globalVisualStyle ?? "",
      primaryCharacter: characterToDraft(
        pkg.generatedBaseline.primaryCharacter
      ),
    };
  }
  return editsFromPackage(pkg);
}

export function sceneFieldsFromScene(scene: SceneCard): SceneEditFields {
  return {
    visualPrompt: scene.visualPrompt,
    narration: scene.narration,
    voiceDirection: scene.voiceDirection ?? "",
    onScreenText: scene.onScreenText ?? "",
    motionPrompt: scene.motionPrompt ?? "",
    assetType: scene.assetType ?? "image",
    characterId: scene.characterId ?? "",
  };
}

export function baselineSceneFields(
  pkg: YouTubeShortFormatPackage,
  sceneId: string
): SceneEditFields {
  const baseline = pkg.generatedBaseline?.scenes?.[sceneId];
  if (baseline) {
    return {
      visualPrompt: baseline.visualPrompt,
      narration: baseline.narration,
      voiceDirection: baseline.voiceDirection ?? "",
      onScreenText: baseline.onScreenText ?? "",
      motionPrompt: baseline.motionPrompt ?? "",
      assetType: baseline.assetType,
      characterId: baseline.characterId ?? "",
    };
  }
  const scene = pkg.scenes.find((s) => s.id === sceneId);
  return scene ? sceneFieldsFromScene(scene) : EMPTY_SCENE;
}

export function sceneEditsFromPackage(
  pkg: YouTubeShortFormatPackage
): Record<string, SceneEditFields> {
  const out: Record<string, SceneEditFields> = {};
  for (const scene of pkg.scenes) {
    out[scene.id] = sceneFieldsFromScene(scene);
  }
  return out;
}

export function shortHasDurableEdits(pkg: ContentFormatPackage | null): boolean {
  if (!pkg || !isShortPackage(pkg) || !pkg.durableEdits) return false;
  const d = pkg.durableEdits;
  return Boolean(
    d.imagePrompt !== undefined ||
      d.voiceoverPrompt !== undefined ||
      d.script !== undefined ||
      d.globalVisualStyle !== undefined ||
      d.primaryCharacter !== undefined ||
      (d.scenes && Object.keys(d.scenes).length > 0)
  );
}

export type ScenePatch = {
  visualPrompt?: string;
  narration?: string;
  voiceDirection?: string;
  onScreenText?: string;
  motionPrompt?: string;
  assetType?: SceneAssetType;
  characterId?: string;
};

export function buildScenePatches(
  pkg: YouTubeShortFormatPackage,
  localById: Record<string, SceneEditFields>
): Record<string, ScenePatch> {
  const patches: Record<string, ScenePatch> = {};
  for (const scene of pkg.scenes) {
    const local = localById[scene.id];
    if (!local) continue;
    const current = sceneFieldsFromScene(scene);
    const patch: ScenePatch = {};
    if (local.visualPrompt !== current.visualPrompt) {
      patch.visualPrompt = local.visualPrompt;
    }
    if (local.narration !== current.narration) {
      patch.narration = local.narration;
    }
    if (local.voiceDirection !== current.voiceDirection) {
      patch.voiceDirection = local.voiceDirection;
    }
    if (local.onScreenText !== current.onScreenText) {
      patch.onScreenText = local.onScreenText;
    }
    if (local.motionPrompt !== current.motionPrompt) {
      patch.motionPrompt = local.motionPrompt;
    }
    if (local.assetType !== current.assetType) {
      patch.assetType = local.assetType;
    }
    if (local.characterId !== current.characterId) {
      // Empty round-trips as an explicit unlink ("no character in this scene").
      patch.characterId = local.characterId.trim();
    }
    if (Object.keys(patch).length > 0) {
      patches[scene.id] = patch;
    }
  }
  return patches;
}

/**
 * Per-scene deep merge. Shallow `{ ...scenePatches, ...linkPatches }` is wrong —
 * link patches would replace entire scene objects and drop prompt fields.
 */
export function mergeScenePatchMaps(
  ...maps: Array<Record<string, ScenePatch>>
): Record<string, ScenePatch> {
  const out: Record<string, ScenePatch> = {};
  for (const map of maps) {
    for (const [sceneId, patch] of Object.entries(map)) {
      out[sceneId] = { ...out[sceneId], ...patch };
    }
  }
  return out;
}
