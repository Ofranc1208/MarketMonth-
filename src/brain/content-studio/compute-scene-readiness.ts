import type {
  SceneCard,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";
import {
  isAssetCurrent,
  isAssetStale,
} from "@/brain/channels/youtube-short/asset-stale-rules";
import {
  lastSuccessfulMatchesScene,
  resolveLastSuccessfulAsset,
} from "@/brain/channels/youtube-short/scene-video-last-good";
import { OPERATOR_STILL_PROVIDER } from "@/brain/channels/youtube-short/scene-render-state";
import { OPERATOR_VIDEO_PROVIDER } from "@/brain/channels/youtube-short/scene-video-state";
import { filledScenesInOrder } from "./blank-scene";
import {
  effectiveOnScreenText,
  normalizeOstHeadlinesStamp,
  ostProvenanceMatches,
  resolveOstTitleColorHex,
} from "./on-screen-text-layout-metrics";
import {
  isFinalShortCurrent,
} from "@/brain/channels/youtube-short/package-assembly-fingerprint";
import {
  isRunningTimedOut,
  type RenderStepKind,
} from "@/brain/channels/youtube-short/in-flight-guard";

export type ReadinessStatus =
  | "missing"
  | "generating"
  | "interrupted"
  | "ready"
  | "outdated"
  | "failed"
  | "not_applicable";

export type SceneAssetReadiness = {
  promptSaved: ReadinessStatus;
  still: ReadinessStatus;
  voice: ReadinessStatus;
  motion: ReadinessStatus;
  composed: ReadinessStatus;
  /** True when all required assets for this scene are Ready. */
  sceneReady: boolean;
  /**
   * Non-blocking hint when narration is likely longer than one Veo clip (8s).
   * Null when under budget or assetType is not video.
   */
  narrationBudgetHint: string | null;
  /** Last-good clip is still current; the latest Veo attempt failed. */
  motionLatestAttemptFailed: boolean;
};

/** Character budget for ~8s TTS at short-form pacing (advisory). */
export const SINGLE_CLIP_NARRATION_CHAR_BUDGET = 125;
/** Word budget for ~8s TTS at short-form pacing (advisory). */
export const SINGLE_CLIP_NARRATION_WORD_BUDGET = 21;

export function narrationExceedsSingleClipBudget(narration: string): boolean {
  const text = narration.trim();
  if (!text) return false;
  if (text.length > SINGLE_CLIP_NARRATION_CHAR_BUDGET) return true;
  const words = text.split(/\s+/).filter(Boolean).length;
  return words > SINGLE_CLIP_NARRATION_WORD_BUDGET;
}

export function narrationSingleClipBudgetHint(
  narration: string,
  assetType?: string
): string | null {
  if ((assetType ?? "image") !== "video") return null;
  if (!narrationExceedsSingleClipBudget(narration)) return null;
  return (
    "Narration may exceed the 8s motion-clip budget — remaining time will hold " +
    "on the last frame. Aim for ~18–21 words (~7–8s)."
  );
}

function textEq(a: string | undefined, b: string | undefined): boolean {
  return (a ?? "").trim() === (b ?? "").trim();
}

const hasText = (value?: string): boolean => Boolean(value?.trim());

/** True when the scene still is an operator-uploaded file (URL kept). */
export function hasOperatorImportedStill(scene: SceneCard): boolean {
  const render = scene.render;
  if (render?.provider !== OPERATOR_STILL_PROVIDER) return false;
  if (!render.assetUrl?.trim()) return false;
  // Field edits may have marked status stale; the file is still the plate.
  return render.status !== "failed";
}

/** True when the scene motion is an operator-uploaded 9:16 clip (URL kept). */
export function hasOperatorImportedVideo(scene: SceneCard): boolean {
  const video = scene.video;
  if (video?.provider !== OPERATOR_VIDEO_PROVIDER) return false;
  const url =
    video.assetUrl?.trim() || video.lastSuccessfulAsset?.assetUrl?.trim();
  if (!url) return false;
  return video.status !== "failed" && video.status !== "running";
}

/**
 * Required Manual scene prompts — Path A: visual + narration;
 * Path B: imported still + narration; Path C: imported clip + narration
 * (motion prompt not required). Motion prompt required for video otherwise.
 * On-screen text optional.
 */
export function manualScenePromptComplete(scene: SceneCard): boolean {
  const hasPlate =
    hasText(scene.visualPrompt) || hasOperatorImportedStill(scene);
  if (!hasPlate) return false;
  if (!hasText(scene.narration)) return false;
  // onScreenText is optional — empty means no burned-in titles.
  const assetType = scene.assetType ?? "image";
  if (
    assetType === "video" &&
    !hasText(scene.motionPrompt) &&
    !hasOperatorImportedVideo(scene)
  ) {
    return false;
  }
  return true;
}

function statusFromAsset(
  asset: { status?: string; assetUrl?: string; startedAt?: string; requestedAt?: string } | undefined,
  opts?: {
    requireUrl?: boolean;
    requireDuration?: boolean;
    durationSeconds?: number;
    step?: RenderStepKind;
    provenanceOk?: boolean;
  }
): ReadinessStatus {
  if (!asset) return "missing";
  const st = asset.status;
  if (st === "running" || st === "queued") {
    if (opts?.step && isRunningTimedOut(asset, opts.step)) {
      return "interrupted";
    }
    return "generating";
  }
  if (st === "failed") return "failed";
  if (isAssetStale(st)) return "outdated";
  if (isAssetCurrent(st) || st === "stubbed") {
    // Prior URL retained on failure must never reach here (status is failed).
    // Succeeded/stubbed without matching provenance is outdated, not Ready.
    if (opts?.provenanceOk === false) return "outdated";
    if (
      opts?.requireUrl !== false &&
      !asset.assetUrl &&
      st !== "dry_run_succeeded"
    ) {
      if (st === "dry_run_succeeded") return "ready";
      return "missing";
    }
    if (
      opts?.requireDuration &&
      (opts.durationSeconds == null || !(opts.durationSeconds > 0))
    ) {
      return "missing";
    }
    return "ready";
  }
  return "missing";
}

function motionReadiness(scene: SceneCard): ReadinessStatus {
  const video = scene.video;
  if (!video) return "missing";
  if (video.status === "running") {
    if (isRunningTimedOut(video, "video")) return "interrupted";
    return "generating";
  }
  const last = resolveLastSuccessfulAsset(video);
  if (last && (last.assetUrl || last.assetRef)) {
    if (!lastSuccessfulMatchesScene(last, scene)) return "outdated";
    return "ready";
  }
  if (video.status === "failed") return "failed";
  if (isAssetStale(video.status)) return "outdated";
  return statusFromAsset(video, { step: "video" });
}

function stillProvenanceOk(scene: SceneCard): boolean {
  const render = scene.render;
  if (!render || !isAssetCurrent(render.status)) return true;
  // Uploaded file is the plate — do not stale it when Visual Prompt is empty.
  if (render.provider === OPERATOR_STILL_PROVIDER) return true;
  // Client-safe: compare stored provenance fields (no node:crypto).
  if (render.visualPromptUsed != null) {
    if (!textEq(scene.visualPrompt, render.visualPromptUsed)) return false;
  }
  if (render.assetTypeUsed != null) {
    if ((scene.assetType ?? "image") !== render.assetTypeUsed) return false;
  }
  return true;
}

function voiceProvenanceOk(scene: SceneCard): boolean {
  const voice = scene.voice;
  if (!voice || !isAssetCurrent(voice.status)) return true;
  if (!voice.scriptUsed) return false;
  return textEq(scene.narration, voice.scriptUsed);
}

function composedProvenanceOk(scene: SceneCard): boolean {
  const composed = scene.composedVideo;
  if (!composed || !isAssetCurrent(composed.status)) return true;
  if (
    composed.onScreenTextUsed != null &&
    !textEq(effectiveOnScreenText(scene), composed.onScreenTextUsed)
  ) {
    return false;
  }
  if (
    (composed.ostHeadlinesUsed ?? null) !==
    normalizeOstHeadlinesStamp(scene.ostHeadlines)
  ) {
    return false;
  }
  if (
    (composed.ostAppearAfterUsed ?? null) !==
    (scene.ostAppearAfterSeconds ?? null)
  ) {
    return false;
  }
  if (
    (composed.ostHideAtUsed ?? null) !== (scene.ostHideAtSeconds ?? null)
  ) {
    return false;
  }
  if (
    scene.ostTitleColor != null ||
    scene.ostTitleColorHex != null ||
    composed.ostTitleColorUsed != null ||
    composed.ostTitleColorHexUsed != null
  ) {
    const burnedHex = resolveOstTitleColorHex(
      composed.ostTitleColorUsed,
      composed.ostTitleColorHexUsed
    );
    const targetHex = resolveOstTitleColorHex(
      scene.ostTitleColor,
      scene.ostTitleColorHex
    );
    if (burnedHex !== targetHex) {
      return false;
    }
  }
  if (
    composed.voiceScriptUsed != null &&
    !textEq(scene.narration, composed.voiceScriptUsed)
  ) {
    return false;
  }
  // Missing or mismatched OST version/preset ⇒ not current (forces recompose).
  return ostProvenanceMatches(composed);
}

/**
 * AssetType-aware scene readiness for the manual Short production loop.
 * Image scenes: motion is not_applicable.
 * Video scenes: motion required.
 * Ready requires status === succeeded (or stubbed/dry_run) AND provenance match.
 * A retained prior URL with failed/stale status never qualifies as Ready.
 */
export function computeSceneReadiness(input: {
  scene: SceneCard;
  /**
   * True when local editor has no unsaved dirty fields for this scene.
   * Prompt row is Ready only when this is true AND required Manual fields
   * (visual or imported still + narration; motion when video) — see
   * manualScenePromptComplete. onScreenText is optional.
   */
  promptSaved: boolean;
}): SceneAssetReadiness {
  const { scene, promptSaved } = input;
  const assetType = scene.assetType ?? "image";

  let still = statusFromAsset(scene.render, {
    step: "image",
    provenanceOk: stillProvenanceOk(scene),
  });
  // Heal Path B: switching to Motion video used to persist render as stale.
  if (
    still === "outdated" &&
    hasOperatorImportedStill(scene)
  ) {
    still = "ready";
  }
  const voice = statusFromAsset(scene.voice, {
    requireUrl: true,
    requireDuration: true,
    durationSeconds: scene.voice?.durationSeconds,
    step: "voice",
    provenanceOk: voiceProvenanceOk(scene),
  });
  let motion =
    assetType === "video" ? motionReadiness(scene) : ("not_applicable" as const);
  if (motion === "outdated" && hasOperatorImportedVideo(scene)) {
    motion = "ready";
  }
  const composed = statusFromAsset(scene.composedVideo, {
    step: "compose",
    provenanceOk: composedProvenanceOk(scene),
  });

  // promptSaved = not dirty; Ready also requires non-empty required fields
  // (empty saved clean slate must not show Prompt Ready).
  const prompt: ReadinessStatus =
    promptSaved && manualScenePromptComplete(scene) ? "ready" : "missing";

  const requiredReady =
    prompt === "ready" &&
    still === "ready" &&
    voice === "ready" &&
    (motion === "ready" || motion === "not_applicable") &&
    composed === "ready";

  return {
    promptSaved: prompt,
    still,
    voice,
    motion,
    composed,
    sceneReady: requiredReady,
    narrationBudgetHint: narrationSingleClipBudgetHint(
      scene.narration ?? "",
      assetType
    ),
    motionLatestAttemptFailed:
      assetType === "video" &&
      motion === "ready" &&
      scene.video?.status === "failed",
  };
}

export type PackageAssemblyReadiness = {
  /** Filled (non-blank) scenes — the ones that take part in the Short. */
  totalScenes: number;
  readyScenes: number;
  /** Filled scene ids in storyboard order. */
  sceneIds: string[];
  readySceneIds: string[];
  /** Untouched scaffold slots; skipped by Build Full Video and assembly. */
  blankScenes: number;
  allReady: boolean;
  label: string;
  /** True when finalShort is succeeded AND sourceHash matches current package. */
  finalShortCurrent: boolean;
};

/**
 * Package readiness counts only filled scenes. Blank scaffold slots (see
 * `isBlankScene`) neither block nor count — a storyboard with one finished
 * scene and one empty slot is "Ready to assemble". Any scene with content
 * must be fully ready.
 */
export function computePackageAssemblyReadiness(
  scenes: SceneCard[],
  /** All scenes treated as prompt-saved when evaluating package assembly from durable state. */
  promptSavedBySceneId?: Record<string, boolean>,
  pkg?: YouTubeShortFormatPackage
): PackageAssemblyReadiness {
  const filled = filledScenesInOrder(scenes);
  const sceneIds = filled.map((s) => s.id);
  const readySceneIds: string[] = [];

  for (const scene of filled) {
    const promptSaved = promptSavedBySceneId?.[scene.id] ?? true;
    const r = computeSceneReadiness({ scene, promptSaved });
    if (r.sceneReady) readySceneIds.push(scene.id);
  }

  const totalScenes = filled.length;
  const blankScenes = scenes.length - totalScenes;
  const readyScenes = readySceneIds.length;
  const allReady = totalScenes > 0 && readyScenes === totalScenes;

  let label: string;
  if (totalScenes === 0) {
    label = "Not ready";
  } else if (readyScenes === 0) {
    label = "Not ready";
  } else if (!allReady) {
    label = `${readyScenes} of ${totalScenes} scenes ready`;
  } else if (blankScenes > 0) {
    label = `Ready to assemble · ${blankScenes} empty ${blankScenes === 1 ? "slot" : "slots"} skipped`;
  } else {
    label = "Ready to assemble";
  }

  const finalShortCurrent = pkg ? isFinalShortCurrent(pkg) : false;

  return {
    totalScenes,
    readyScenes,
    sceneIds,
    readySceneIds,
    blankScenes,
    allReady,
    label,
    finalShortCurrent,
  };
}
