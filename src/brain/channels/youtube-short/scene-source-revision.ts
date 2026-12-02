import { createHash } from "node:crypto";

import {
  loadLatestProductionBundle,
  loadProductionBundle,
} from "@/brain/content-studio/bundle-store";
import type {
  ContentProductionBundle,
  SceneCard,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";
import {
  OST_LAYOUT_VERSION,
  effectiveOnScreenText,
  normalizeOstHeadlinesStamp,
  normalizeOstTitleColorHex,
  resolveOstAnimationPreset,
  type OstHeadline,
} from "@/brain/content-studio/on-screen-text-layout-metrics";

import { hashSceneRenderSource } from "./compose-effective-image-prompt";
import { composeEffectiveVeoPrompt } from "./compose-effective-veo-prompt";
import { lastSuccessfulPreviewUrl } from "./scene-video-last-good";
import { isSceneCharacterLinked } from "./youtube-short-draft";

function sha256Json(payload: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(payload), "utf8")
    .digest("hex");
}

/** Deterministic voice content revision (narration + voiceDirection). */
export function hashSceneVoiceSource(input: {
  narration: string;
  voiceDirection?: string;
}): string {
  return sha256Json({
    narration: input.narration.trim(),
    voiceDirection: (input.voiceDirection ?? "").trim(),
  });
}

/** Deterministic Veo content revision (effective prompt + still URL). */
export function hashSceneVideoSource(input: {
  veoPrompt: string;
  sourceImageUrl: string;
}): string {
  return sha256Json({
    veoPrompt: input.veoPrompt.trim(),
    sourceImageUrl: input.sourceImageUrl.trim(),
  });
}

/** Deterministic compose content revision (inputs that define the MP4). */
export function hashSceneComposeSource(input: {
  onScreenText: string;
  narration: string;
  voiceScriptUsed: string;
  sourceVoiceUrl: string;
  sourceVisualUrl: string;
  ostLayoutVersion: number;
  ostAnimationPreset: string;
  ostAppearAfterSeconds?: number | null;
  ostHideAtSeconds?: number | null;
  ostTitleColor?: string | null;
  ostTitleColorHex?: string | null;
  ostHeadlines?: readonly OstHeadline[] | null;
}): string {
  return sha256Json({
    onScreenText: effectiveOnScreenText({
      ostHeadlines: input.ostHeadlines,
      onScreenText: input.onScreenText,
    }),
    narration: input.narration.trim(),
    voiceScriptUsed: input.voiceScriptUsed.trim(),
    sourceVoiceUrl: input.sourceVoiceUrl.trim(),
    sourceVisualUrl: input.sourceVisualUrl.trim(),
    ostLayoutVersion: input.ostLayoutVersion,
    ostAnimationPreset: input.ostAnimationPreset,
    ostAppearAfterSeconds: input.ostAppearAfterSeconds ?? null,
    ostHideAtSeconds: input.ostHideAtSeconds ?? null,
    ostTitleColor: input.ostTitleColor ?? "sage",
    ostTitleColorHex: normalizeOstTitleColorHex(input.ostTitleColorHex),
    ostHeadlines: normalizeOstHeadlinesStamp(input.ostHeadlines),
  });
}

export function currentVoiceSourceRevision(scene: SceneCard): string {
  return hashSceneVoiceSource({
    narration: scene.narration,
    voiceDirection: scene.voiceDirection,
  });
}

/**
 * Still-render content revision — must match prepare-scene-render so linked
 * scenes do not false-stale after a successful image render.
 */
export function currentImageSourceRevision(
  scene: SceneCard,
  shortPkg: YouTubeShortFormatPackage
): string {
  return hashSceneRenderSource({
    visualPrompt: scene.visualPrompt,
    assetType: scene.assetType ?? "image",
    characterLinked: isSceneCharacterLinked(scene, shortPkg.primaryCharacter),
  });
}

/**
 * Veo content revision — motion, spoken line, delivery, and still URL.
 * Appearance/continuity text is omitted so linked vs unlinked stay in parity.
 */
export function currentVideoSourceRevision(
  scene: SceneCard,
  _shortPkg: YouTubeShortFormatPackage
): string {
  const motionPrompt = (scene.motionPrompt ?? "").trim();
  const visualPrompt = scene.visualPrompt.trim();
  const veoPrompt = composeEffectiveVeoPrompt({
    motionPrompt,
    visualPrompt,
    narration: scene.narration,
    voiceDirection: scene.voiceDirection,
  });
  return hashSceneVideoSource({
    veoPrompt,
    sourceImageUrl: scene.render?.assetUrl?.trim() || "",
  });
}

export function currentComposeSourceRevision(scene: SceneCard): string {
  const stillUrl = scene.render?.assetUrl?.trim() || "";
  const assetType = scene.assetType ?? "image";
  const plateUrl =
    assetType === "video"
      ? lastSuccessfulPreviewUrl(scene.video) ||
        scene.video?.assetUrl?.trim() ||
        ""
      : stillUrl;
  return hashSceneComposeSource({
    onScreenText: effectiveOnScreenText(scene),
    narration: scene.narration,
    voiceScriptUsed: scene.voice?.scriptUsed ?? "",
    sourceVoiceUrl: scene.voice?.assetUrl?.trim() || "",
    sourceVisualUrl: plateUrl,
    ostLayoutVersion: OST_LAYOUT_VERSION,
    ostAnimationPreset: resolveOstAnimationPreset(),
    ostAppearAfterSeconds: scene.ostAppearAfterSeconds ?? null,
    ostHideAtSeconds: scene.ostHideAtSeconds ?? null,
    ostTitleColor: scene.ostTitleColor ?? "sage",
    ostTitleColorHex: scene.ostTitleColorHex ?? null,
    ostHeadlines: scene.ostHeadlines,
  });
}

export type ContentRevisionOk = {
  ok: true;
  bundle: ContentProductionBundle;
  shortPkg: YouTubeShortFormatPackage;
  scene: SceneCard;
};

export type ContentRevisionStale = {
  ok: false;
  code: string;
  message: string;
  bundle?: ContentProductionBundle;
  /** True when this in-flight attempt still owns the asset slot. */
  stillOurs: boolean;
};

/**
 * Reload durable package and verify the scene content revision still matches
 * the revision captured when the render started. Mirrors image apply-stale-or-final.
 */
export function verifySceneContentRevision(input: {
  atomId: string;
  atomRevision: number;
  sceneId: string;
  expectedRevision: string;
  computeCurrent: (
    scene: SceneCard,
    shortPkg: YouTubeShortFormatPackage
  ) => string;
  /** Asset field to inspect for stillOurs (voice | video | composedVideo). */
  assetField: "voice" | "video" | "composedVideo";
  codePrefix: "short_voice" | "short_video" | "short_compose";
}): ContentRevisionOk | ContentRevisionStale {
  const code = `${input.codePrefix}.stale_scene_revision`;
  const message =
    "Scene changed during generation — result discarded";

  const reloaded =
    loadProductionBundle(input.atomId, input.atomRevision) ??
    loadLatestProductionBundle(input.atomId);
  if (!reloaded || reloaded.atomRevision !== input.atomRevision) {
    return {
      ok: false,
      code,
      message: "Production bundle changed — discard stale render result",
      stillOurs: false,
    };
  }

  const shortPkg = reloaded.packages.find(
    (p): p is YouTubeShortFormatPackage => p.formatId === "youtube_short"
  );
  if (!shortPkg) {
    return {
      ok: false,
      code,
      message: "youtube_short package missing — discard stale render result",
      bundle: reloaded,
      stillOurs: false,
    };
  }

  const scene = shortPkg.scenes.find((s) => s.id === input.sceneId);
  if (!scene) {
    return {
      ok: false,
      code,
      message: `Scene ${input.sceneId} no longer exists — discard stale render result`,
      bundle: reloaded,
      stillOurs: false,
    };
  }

  const current = input.computeCurrent(scene, shortPkg);
  if (current === input.expectedRevision) {
    return { ok: true, bundle: reloaded, shortPkg, scene };
  }

  const asset = scene[input.assetField] as
    | { status?: string; sourceRevision?: string }
    | undefined;
  const stillOurs =
    asset?.sourceRevision === input.expectedRevision ||
    asset?.status === "running" ||
    asset?.status === "queued";

  return {
    ok: false,
    code,
    message,
    bundle: reloaded,
    stillOurs,
  };
}
