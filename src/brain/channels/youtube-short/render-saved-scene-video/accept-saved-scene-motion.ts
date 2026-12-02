import type { ContentProductionBundle } from "@/brain/content-studio/schemas/format-package";

import { checkInFlight } from "../in-flight-guard";
import {
  persistShortPackageMutation,
  readStudioGeneration,
} from "../persist-short-package";
import { resolveLockedShortScene } from "../resolve-locked-short-scene";
import {
  buildOperatorAcceptedMotion,
  resolveLastSuccessfulAsset,
} from "../scene-video-last-good";
import type { SceneVideoState } from "../scene-video-state";

export type AcceptSavedSceneMotionInput = {
  atomId: string;
  sceneId: string;
  formatId?: string;
  companyIdHint?: string;
  /** false clears a previous acceptance and restores provenance reporting. */
  accepted: boolean;
};

export type AcceptSavedSceneMotionResult =
  | {
      ok: true;
      status: 200;
      atomId: string;
      sceneId: string;
      bundle: ContentProductionBundle;
      video: SceneVideoState;
      message: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
      code: string;
      bundle?: ContentProductionBundle;
    };

/**
 * Record (or withdraw) operator approval of the existing motion clip for the
 * scene's current still + motion prompt. Does not touch the clip, its status,
 * or downstream assets — only the provenance verdict the checklist and the
 * compose gate read. Editing either input later invalidates the approval.
 */
export async function acceptYouTubeShortSavedSceneMotion(
  input: AcceptSavedSceneMotionInput
): Promise<AcceptSavedSceneMotionResult> {
  const resolved = await resolveLockedShortScene({
    atomId: input.atomId,
    sceneId: input.sceneId,
    companyIdHint: input.companyIdHint,
    formatId: input.formatId,
    codePrefix: "short_video",
    featureLabel: "scene video",
    lockedAction: "accepting a motion clip",
  });
  if (!resolved.ok) return resolved;

  const { atomId, sceneId, bundle, shortPkg, scene } = resolved.resolved;

  if ((scene.assetType ?? "image") !== "video") {
    return {
      ok: false,
      status: 422,
      error: "Scene is not a motion scene — nothing to accept",
      code: "short_video.not_motion_scene",
      bundle,
    };
  }

  const inFlight = checkInFlight(scene.video, "video");
  if (!inFlight.ok && inFlight.kind === "conflict") {
    return {
      ok: false,
      status: inFlight.status,
      error:
        "Video generation is still running — wait for it before accepting a clip",
      code: "short_video.already_running",
      bundle,
    };
  }

  const prior = scene.video;
  const last = resolveLastSuccessfulAsset(prior);
  if (!prior || !last || !(last.assetUrl || last.assetRef)) {
    return {
      ok: false,
      status: 422,
      error: "No motion clip to accept — generate the video first",
      code: "short_video.missing_clip",
      bundle,
    };
  }

  if (input.accepted && !scene.render?.assetUrl?.trim()) {
    return {
      ok: false,
      status: 422,
      error: "Scene still is missing — cannot pin an accepted clip to it",
      code: "short_video.missing_still",
      bundle,
    };
  }

  const now = new Date().toISOString();
  const next: SceneVideoState = { ...prior, updatedAt: now };
  if (input.accepted) {
    next.operatorAcceptedAsset = buildOperatorAcceptedMotion(scene, now);
  } else {
    delete next.operatorAcceptedAsset;
  }

  const { bundle: nextBundle } = await persistShortPackageMutation({
    atomId: bundle.atomId,
    atomRevision: bundle.atomRevision,
    expectedStudioGeneration: readStudioGeneration(shortPkg),
    sceneId,
    mutate: (latest) => ({
      ...latest,
      scenes: latest.scenes.map((s) =>
        s.id === sceneId ? { ...s, video: next } : s
      ),
    }),
  });

  return {
    ok: true,
    status: 200,
    atomId,
    sceneId,
    bundle: nextBundle,
    video: next,
    message: input.accepted
      ? "Motion clip accepted for the current still and prompt"
      : "Motion clip acceptance cleared",
  };
}
