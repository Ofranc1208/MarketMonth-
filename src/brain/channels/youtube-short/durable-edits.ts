import {
  deriveOnScreenTextFromHeadlines,
  hasOstHeadlines,
} from "@/brain/content-studio/on-screen-text-spec";
import type {
  SceneCard,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";

import {
  youtubeShortDurableEditsSchema,
  youtubeShortDurableSceneEditSchema,
  youtubeShortGeneratedBaselineSchema,
  type YouTubeShortDurableEdits,
  type YouTubeShortDurableSceneBaseline,
  type YouTubeShortDurableSceneEdit,
  type YouTubeShortGeneratedBaseline,
} from "./youtube-short-draft";

function sceneBaselineFromScene(
  scene: SceneCard
): YouTubeShortDurableSceneBaseline {
  return {
    visualPrompt: scene.visualPrompt,
    narration: scene.narration,
    voiceDirection: scene.voiceDirection,
    onScreenText: scene.onScreenText,
    ...(scene.ostAppearAfterSeconds != null
      ? { ostAppearAfterSeconds: scene.ostAppearAfterSeconds }
      : {}),
    ...(scene.ostHideAtSeconds != null
      ? { ostHideAtSeconds: scene.ostHideAtSeconds }
      : {}),
    ...(scene.ostTitleColor ? { ostTitleColor: scene.ostTitleColor } : {}),
    ...(scene.ostTitleColorHex
      ? { ostTitleColorHex: scene.ostTitleColorHex }
      : {}),
    ...(scene.ostHeadlines ? { ostHeadlines: scene.ostHeadlines } : {}),
    motionPrompt: scene.motionPrompt,
    assetType: scene.assetType ?? "image",
    ...(scene.characterId ? { characterId: scene.characterId } : {}),
  };
}

export function baselineFromPackage(
  pkg: YouTubeShortFormatPackage
): YouTubeShortGeneratedBaseline {
  const scenes: Record<string, YouTubeShortDurableSceneBaseline> = {};
  for (const scene of pkg.scenes) {
    scenes[scene.id] = sceneBaselineFromScene(scene);
  }
  return youtubeShortGeneratedBaselineSchema.parse({
    imagePrompt: pkg.imagePrompt,
    voiceoverPrompt: pkg.voiceoverPrompt,
    script: pkg.script,
    globalVisualStyle: pkg.globalVisualStyle,
    ...(pkg.primaryCharacter
      ? { primaryCharacter: pkg.primaryCharacter }
      : {}),
    scenes,
  });
}

/**
 * Field-by-field effective scene:
 *   { ...generatedScene, ...generatedBaselineScene, ...durableSceneEdit }
 */
export function resolveEffectiveScene(
  generatedScene: SceneCard,
  baselineScene: YouTubeShortDurableSceneBaseline | undefined,
  durableSceneEdit: YouTubeShortDurableSceneEdit | undefined
): SceneCard {
  const {
    ostAppearAfterSeconds: durableAppear,
    ostHideAtSeconds: durableHide,
    ostTitleColor: durableTitleColor,
    ostTitleColorHex: durableTitleHex,
    ostHeadlines: durableHeadlines,
    narratorVoice: durableNarrator,
    ...restDurable
  } = durableSceneEdit ?? {};
  const merged: SceneCard = {
    ...generatedScene,
    ...(baselineScene ?? {}),
    ...restDurable,
    ...(durableAppear != null ? { ostAppearAfterSeconds: durableAppear } : {}),
    ...(durableHide != null ? { ostHideAtSeconds: durableHide } : {}),
    ...(durableTitleColor != null ? { ostTitleColor: durableTitleColor } : {}),
    ...(durableTitleHex != null ? { ostTitleColorHex: durableTitleHex } : {}),
    ...(durableHeadlines != null ? { ostHeadlines: durableHeadlines } : {}),
  };
  // An empty durable characterId means "this scene has no character". The scene
  // card carries either a non-empty id or no key at all.
  if (!merged.characterId?.trim()) delete merged.characterId;
  if (durableNarrator?.trim()) merged.narratorVoice = durableNarrator.trim();
  else delete merged.narratorVoice;
  // Durable null clears a baseline cue (omit, do not persist null on the card).
  if (durableAppear === null) delete merged.ostAppearAfterSeconds;
  if (durableHide === null) delete merged.ostHideAtSeconds;
  if (durableTitleColor === null) delete merged.ostTitleColor;
  if (durableTitleHex === null) delete merged.ostTitleColorHex;
  if (durableHeadlines === null) delete merged.ostHeadlines;
  if (merged.ostAppearAfterSeconds == null) delete merged.ostAppearAfterSeconds;
  if (merged.ostHideAtSeconds == null) delete merged.ostHideAtSeconds;
  if (merged.ostTitleColor == null) delete merged.ostTitleColor;
  if (merged.ostTitleColorHex == null) delete merged.ostTitleColorHex;
  if (!hasOstHeadlines(merged.ostHeadlines)) {
    delete merged.ostHeadlines;
  } else {
    merged.onScreenText = deriveOnScreenTextFromHeadlines(merged.ostHeadlines);
  }
  return merged;
}

export function applyEffectiveFieldsToShortPackage(
  pkg: YouTubeShortFormatPackage
): YouTubeShortFormatPackage {
  const baseline = pkg.generatedBaseline ?? baselineFromPackage(pkg);
  const durable = pkg.durableEdits;

  const scenes = pkg.scenes.map((scene) =>
    resolveEffectiveScene(
      scene,
      baseline.scenes[scene.id],
      durable?.scenes?.[scene.id]
    )
  );

  const globalVisualStyle =
    durable?.globalVisualStyle ?? baseline.globalVisualStyle;
  const primaryCharacter =
    durable?.primaryCharacter ?? baseline.primaryCharacter;

  return {
    ...pkg,
    generatedBaseline: baseline,
    imagePrompt: durable?.imagePrompt ?? baseline.imagePrompt,
    voiceoverPrompt: durable?.voiceoverPrompt ?? baseline.voiceoverPrompt,
    script: durable?.script ?? baseline.script,
    globalVisualStyle,
    primaryCharacter,
    scenes,
  };
}

/** Merge sparse incoming durable edits into existing (scenes merged per id, field-level). */
export function mergeDurableEdits(
  existing: YouTubeShortDurableEdits | undefined,
  incoming: YouTubeShortDurableEdits
): YouTubeShortDurableEdits {
  const parsedIncoming = youtubeShortDurableEditsSchema.parse(incoming);
  const mergedScenes: Record<string, YouTubeShortDurableSceneEdit> = {
    ...(existing?.scenes ?? {}),
  };

  if (parsedIncoming.scenes) {
    for (const [sceneId, patch] of Object.entries(parsedIncoming.scenes)) {
      const next = {
        ...(mergedScenes[sceneId] ?? {}),
        ...patch,
      };
      const cleaned: YouTubeShortDurableSceneEdit = {};
      if (next.visualPrompt !== undefined) cleaned.visualPrompt = next.visualPrompt;
      if (next.narration !== undefined) cleaned.narration = next.narration;
      if (next.voiceDirection !== undefined) {
        cleaned.voiceDirection = next.voiceDirection;
      }
      if (next.onScreenText !== undefined) cleaned.onScreenText = next.onScreenText;
      if (next.ostAppearAfterSeconds !== undefined) {
        if (next.ostAppearAfterSeconds !== null) {
          cleaned.ostAppearAfterSeconds = next.ostAppearAfterSeconds;
        }
      }
      if (next.ostHideAtSeconds !== undefined) {
        if (next.ostHideAtSeconds !== null) {
          cleaned.ostHideAtSeconds = next.ostHideAtSeconds;
        }
      }
      if (next.ostTitleColor !== undefined) {
        if (next.ostTitleColor !== null) {
          cleaned.ostTitleColor = next.ostTitleColor;
        }
      }
      if (next.ostTitleColorHex !== undefined) {
        if (next.ostTitleColorHex !== null) {
          cleaned.ostTitleColorHex = next.ostTitleColorHex;
        }
      }
      if (next.ostHeadlines !== undefined) {
        cleaned.ostHeadlines = next.ostHeadlines;
      }
      if (next.motionPrompt !== undefined) cleaned.motionPrompt = next.motionPrompt;
      if (next.assetType !== undefined) cleaned.assetType = next.assetType;
      if (next.characterId !== undefined) cleaned.characterId = next.characterId;
      if (next.narratorVoice !== undefined && next.narratorVoice.trim()) {
        cleaned.narratorVoice = next.narratorVoice.trim();
      }
      if (Object.keys(cleaned).length === 0) {
        delete mergedScenes[sceneId];
      } else {
        mergedScenes[sceneId] =
          youtubeShortDurableSceneEditSchema.parse(cleaned);
      }
    }
  }

  const merged: YouTubeShortDurableEdits = {
    ...(existing ?? {}),
  };
  if (parsedIncoming.imagePrompt !== undefined) {
    merged.imagePrompt = parsedIncoming.imagePrompt;
  }
  if (parsedIncoming.voiceoverPrompt !== undefined) {
    merged.voiceoverPrompt = parsedIncoming.voiceoverPrompt;
  }
  if (parsedIncoming.script !== undefined) {
    merged.script = parsedIncoming.script;
  }
  if (parsedIncoming.globalVisualStyle !== undefined) {
    merged.globalVisualStyle = parsedIncoming.globalVisualStyle;
  }
  if (parsedIncoming.primaryCharacter !== undefined) {
    merged.primaryCharacter = parsedIncoming.primaryCharacter;
  }
  if (parsedIncoming.narratorVoice !== undefined) {
    const voice = parsedIncoming.narratorVoice.trim();
    if (voice) merged.narratorVoice = voice;
    else delete merged.narratorVoice;
  }
  if (Object.keys(mergedScenes).length > 0) {
    merged.scenes = mergedScenes;
  } else {
    delete merged.scenes;
  }

  return youtubeShortDurableEditsSchema.parse(merged);
}

/**
 * Locked merge policy (ADR 0006 / Phase 2–3B):
 * - Effective fields merge field-by-field over generatedBaseline.
 * - On regenerate: refresh generatedBaseline; re-apply prior durableEdits.
 * - PATCH merges into existing durableEdits (sparse scene map preserved).
 */
export function applyDurableEditsToShortPackage(
  pkg: YouTubeShortFormatPackage,
  edits: YouTubeShortDurableEdits
): YouTubeShortFormatPackage {
  const baseline = pkg.generatedBaseline ?? baselineFromPackage(pkg);
  const durableEdits = mergeDurableEdits(pkg.durableEdits, edits);
  return applyEffectiveFieldsToShortPackage({
    ...pkg,
    generatedBaseline: baseline,
    durableEdits,
  });
}

export function resetShortPackageToGeneratedBaseline(
  pkg: YouTubeShortFormatPackage
): YouTubeShortFormatPackage {
  const baseline = pkg.generatedBaseline ?? baselineFromPackage(pkg);
  const scenes = pkg.scenes.map((scene) =>
    resolveEffectiveScene(scene, baseline.scenes[scene.id], undefined)
  );
  return {
    ...pkg,
    durableEdits: undefined,
    imagePrompt: baseline.imagePrompt,
    voiceoverPrompt: baseline.voiceoverPrompt,
    script: baseline.script,
    globalVisualStyle: baseline.globalVisualStyle,
    primaryCharacter: baseline.primaryCharacter,
    scenes,
    generatedBaseline: baseline,
  };
}

export function resetShortSceneToGeneratedBaseline(
  pkg: YouTubeShortFormatPackage,
  sceneId: string
): YouTubeShortFormatPackage {
  const baseline = pkg.generatedBaseline ?? baselineFromPackage(pkg);
  if (!pkg.scenes.some((s) => s.id === sceneId)) {
    throw new Error(`Unknown scene id: ${sceneId}`);
  }

  const nextScenesMap = { ...(pkg.durableEdits?.scenes ?? {}) };
  delete nextScenesMap[sceneId];

  let durableEdits: YouTubeShortDurableEdits | undefined = pkg.durableEdits
    ? { ...pkg.durableEdits }
    : undefined;

  if (durableEdits) {
    if (Object.keys(nextScenesMap).length > 0) {
      durableEdits.scenes = nextScenesMap;
    } else {
      delete durableEdits.scenes;
    }
    const hasPackageOverride =
      durableEdits.imagePrompt !== undefined ||
      durableEdits.voiceoverPrompt !== undefined ||
      durableEdits.script !== undefined ||
      durableEdits.globalVisualStyle !== undefined ||
      durableEdits.primaryCharacter !== undefined ||
      durableEdits.narratorVoice !== undefined;
    if (!hasPackageOverride && !durableEdits.scenes) {
      durableEdits = undefined;
    } else if (durableEdits) {
      durableEdits = youtubeShortDurableEditsSchema.parse(durableEdits);
    }
  }

  return applyEffectiveFieldsToShortPackage({
    ...pkg,
    generatedBaseline: baseline,
    durableEdits,
  });
}
