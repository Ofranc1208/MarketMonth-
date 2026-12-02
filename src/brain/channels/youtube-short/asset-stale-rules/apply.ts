import type {
  SceneCard,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";
import {
  isSceneCharacterLinked,
  type PrimaryCharacter,
} from "../youtube-short-draft";

import type { SceneComposedVideoState } from "../scene-composed-video-state";
import {
  OPERATOR_STILL_PROVIDER,
  type SceneRenderState,
} from "../scene-render-state";
import {
  OPERATOR_VIDEO_PROVIDER,
  type SceneVideoState,
} from "../scene-video-state";
import type { SceneVoiceState } from "../scene-voice-state";

import { traceShortAssetStale } from "../short-pipeline-trace";

import { invalidateFinalShort } from "./cascades";
import { computeSceneStaleFlags } from "./flags";
import { markStale, textEq } from "./internal";
import type { SceneStaleFlags } from "./types";

function characterFingerprint(
  character: PrimaryCharacter | undefined
): string {
  if (!character) return "";
  return [
    character.id,
    character.identityPrompt.trim(),
    character.continuityPrompt.trim(),
    character.referenceImageUrl ?? "",
    character.referenceAssetRef ?? "",
    character.status,
  ].join("|");
}

function applyFlagsToScene(
  scene: SceneCard,
  flags: SceneStaleFlags,
  now: string
): SceneCard {
  let next: SceneCard = scene;
  if (flags.render) {
    next = {
      ...next,
      render: markStale(next.render as SceneRenderState | undefined, now),
    };
  }
  if (flags.voice) {
    next = {
      ...next,
      voice: markStale(next.voice as SceneVoiceState | undefined, now),
    };
  }
  if (flags.video) {
    next = {
      ...next,
      video: markStale(next.video as SceneVideoState | undefined, now),
    };
  }
  if (flags.composedVideo) {
    next = {
      ...next,
      composedVideo: markStale(
        next.composedVideo as SceneComposedVideoState | undefined,
        now
      ),
    };
  }
  return healOperatorImportedVideo(healOperatorImportedStill(next));
}

/** Uploaded plate stays succeeded even if an older save marked it stale. */
function healOperatorImportedStill(scene: SceneCard): SceneCard {
  const render = scene.render;
  if (
    render?.provider !== OPERATOR_STILL_PROVIDER ||
    render.status !== "stale" ||
    !render.assetUrl?.trim()
  ) {
    return scene;
  }
  return {
    ...scene,
    render: {
      ...render,
      status: "succeeded",
    },
  };
}

/** Uploaded clip stays succeeded even if an older save marked it stale. */
function healOperatorImportedVideo(scene: SceneCard): SceneCard {
  const video = scene.video;
  if (
    video?.provider !== OPERATOR_VIDEO_PROVIDER ||
    video.status !== "stale" ||
    !(video.assetUrl?.trim() || video.lastSuccessfulAsset?.assetUrl?.trim())
  ) {
    return scene;
  }
  return {
    ...scene,
    video: {
      ...video,
      status: "succeeded",
    },
  };
}

function sceneStructureFingerprint(pkg: YouTubeShortFormatPackage): string {
  return [...pkg.scenes]
    .sort((a, b) => a.order - b.order)
    .map((s) => `${s.id}:${s.order}`)
    .join("|");
}

/**
 * After durable edits are applied, mark downstream assets stale when their
 * source fields changed. Preserves assetUrl for comparison; status becomes
 * `stale` so Ready/assembly gates exclude them.
 */
export function applyAssetStaleRules(
  before: YouTubeShortFormatPackage,
  after: YouTubeShortFormatPackage
): YouTubeShortFormatPackage {
  const now = new Date().toISOString();
  const beforeById = new Map(before.scenes.map((s) => [s.id, s]));
  let anyStale = false;

  const globalStyleChanged = !textEq(
    before.globalVisualStyle,
    after.globalVisualStyle
  );

  const characterChanged =
    characterFingerprint(before.primaryCharacter) !==
    characterFingerprint(after.primaryCharacter);

  const scenes = after.scenes.map((scene) => {
    const prev = beforeById.get(scene.id);
    if (!prev) {
      // New scene — package assembly inputs changed.
      anyStale = true;
      return healOperatorImportedVideo(healOperatorImportedStill(scene));
    }

    const flags = computeSceneStaleFlags(prev, scene);
    // A character edit only touches the scenes that carry the character —
    // scenes it left, and scenes it is in now.
    const characterAffectsScene =
      characterChanged &&
      (isSceneCharacterLinked(prev, before.primaryCharacter) ||
        isSceneCharacterLinked(scene, after.primaryCharacter));
    if (globalStyleChanged || characterAffectsScene) {
      flags.render = true;
      flags.video = true;
      flags.composedVideo = true;
    }
    // Uploaded file is the plate — GVS / character edits must not force Gemini.
    if (scene.render?.provider === OPERATOR_STILL_PROVIDER) {
      flags.render = false;
    }
    if (scene.video?.provider === OPERATOR_VIDEO_PROVIDER) {
      flags.video = false;
    }

    if (
      !flags.render &&
      !flags.voice &&
      !flags.video &&
      !flags.composedVideo
    ) {
      return healOperatorImportedVideo(healOperatorImportedStill(scene));
    }

    anyStale = true;
    const triggerFields: string[] = [];
    if (globalStyleChanged) triggerFields.push("globalVisualStyle");
    if (characterAffectsScene) triggerFields.push("primaryCharacter");
    if (flags.render) {
      traceShortAssetStale({
        sceneId: scene.id,
        assetKind: "image",
        triggerFields: [...triggerFields, "visualPrompt"],
        keptUrl: Boolean(scene.render?.assetUrl),
      });
    }
    if (flags.voice) {
      traceShortAssetStale({
        sceneId: scene.id,
        assetKind: "voice",
        triggerFields: [...triggerFields, "narration", "voiceDirection"],
        keptUrl: Boolean(scene.voice?.assetUrl),
      });
    }
    if (flags.video) {
      traceShortAssetStale({
        sceneId: scene.id,
        assetKind: "video",
        triggerFields: [...triggerFields, "motionPrompt", "still"],
        keptUrl: Boolean(scene.video?.assetUrl),
      });
    }
    if (flags.composedVideo) {
      traceShortAssetStale({
        sceneId: scene.id,
        assetKind: "compose",
        triggerFields: [...triggerFields, "onScreenText", "upstream"],
        keptUrl: Boolean(scene.composedVideo?.assetUrl),
      });
    }
    return applyFlagsToScene(scene, flags, now);
  });

  const structureChanged = sceneStructureFingerprint(before) !==
    sceneStructureFingerprint(after);
  if (structureChanged) {
    anyStale = true;
  }

  let next: YouTubeShortFormatPackage = { ...after, scenes };

  // Invalidate package-level final Short when any scene asset went stale
  // or scene set / order changed.
  if (anyStale) {
    next = invalidateFinalShort(next, now);
  }

  return next;
}
