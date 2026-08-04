import type { YouTubeShortFormatPackage } from "@/brain/content-studio/schemas/format-package";

import { DEFAULT_EMPTY_SCENE_SECONDS } from "./effective-scene-duration";
import { createEmptySceneCard } from "./scene-structure";
import {
  YOUTUBE_SHORT_SCENE_COUNT_MIN,
  type YouTubeShortDurableEdits,
  type YouTubeShortDurableSceneBaseline,
  type YouTubeShortDurableSceneEdit,
  type YouTubeShortGeneratedBaseline,
} from "./youtube-short-draft";

/** Neutral shell text for schema min(1) fields — never used as scene provider input. */
export const CLEAN_SLATE_SHELL_PLACEHOLDER = "(blank slate)";

function emptySceneEdit(): YouTubeShortDurableSceneEdit {
  return {
    visualPrompt: "",
    narration: "",
    voiceDirection: "",
    onScreenText: "",
    motionPrompt: "",
    assetType: "image",
  };
}

function emptySceneBaseline(): YouTubeShortDurableSceneBaseline {
  return {
    visualPrompt: "",
    narration: "",
    voiceDirection: "",
    onScreenText: "",
    motionPrompt: "",
    assetType: "image",
  };
}

export function nextStudioGeneration(
  pkg: YouTubeShortFormatPackage
): number {
  const current = pkg.studioGeneration;
  if (typeof current === "number" && Number.isFinite(current) && current >= 0) {
    return Math.floor(current) + 1;
  }
  return 1;
}

/**
 * Allow-list blank Manual Short slate for testing.
 * Fresh scene ids, empty durable edits (Manual on reload), rewritten baseline,
 * no media / character / finalShort. Does not clone unknown prior fields.
 */
export function resetShortPackageToCleanSlate(
  pkg: YouTubeShortFormatPackage
): {
  package: YouTubeShortFormatPackage;
  selectedSceneIdHint: string;
} {
  const scenes = Array.from({ length: YOUTUBE_SHORT_SCENE_COUNT_MIN }, (_, i) =>
    createEmptySceneCard(i)
  );
  const id0 = scenes[0]!.id;
  const id1 = scenes[1]!.id;

  const durableScenes: Record<string, YouTubeShortDurableSceneEdit> = {
    [id0]: emptySceneEdit(),
    [id1]: emptySceneEdit(),
  };
  const baselineScenes: Record<string, YouTubeShortDurableSceneBaseline> = {
    [id0]: emptySceneBaseline(),
    [id1]: emptySceneBaseline(),
  };

  const durableEdits: YouTubeShortDurableEdits = {
    globalVisualStyle: "",
    scenes: durableScenes,
  };

  const generatedBaseline: YouTubeShortGeneratedBaseline = {
    imagePrompt: CLEAN_SLATE_SHELL_PLACEHOLDER,
    voiceoverPrompt: CLEAN_SLATE_SHELL_PLACEHOLDER,
    script: CLEAN_SLATE_SHELL_PLACEHOLDER,
    globalVisualStyle: "",
    scenes: baselineScenes,
  };

  const durationSeconds = scenes.reduce(
    (sum, s) => sum + (s.durationSeconds || DEFAULT_EMPTY_SCENE_SECONDS),
    0
  );

  const next: YouTubeShortFormatPackage = {
    id: pkg.id,
    atomId: pkg.atomId,
    atomRevision: pkg.atomRevision,
    formatId: "youtube_short",
    status: pkg.status,
    title: pkg.title,
    durationSeconds,
    aspectRatio: "9:16",
    hook: pkg.hook,
    voiceoverPrompt: CLEAN_SLATE_SHELL_PLACEHOLDER,
    imagePrompt: CLEAN_SLATE_SHELL_PLACEHOLDER,
    script: CLEAN_SLATE_SHELL_PLACEHOLDER,
    globalVisualStyle: "",
    scenes,
    caption: pkg.caption,
    audienceAction: pkg.audienceAction,
    brandBridge: pkg.brandBridge,
    disclaimer: pkg.disclaimer,
    evidenceRefs: [...pkg.evidenceRefs],
    unresolvedResearch: [...pkg.unresolvedResearch],
    warnings: [...pkg.warnings],
    generation: { ...pkg.generation },
    generatedBaseline,
    durableEdits,
    studioGeneration: nextStudioGeneration(pkg),
  };

  return { package: next, selectedSceneIdHint: id0 };
}
