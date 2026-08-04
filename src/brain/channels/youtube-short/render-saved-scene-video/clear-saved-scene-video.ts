import { deleteSceneVideoFromImageKit } from "@/brain/render";

import { checkInFlight } from "../in-flight-guard";
import {
  persistShortPackageMutation,
  readStudioGeneration,
} from "../persist-short-package";
import { resolveLockedShortScene } from "../resolve-locked-short-scene";

import { withoutSceneVideo } from "./persist-scene-video";
import type {
  ClearSavedSceneVideoResult,
  RenderSavedSceneVideoDeps,
  RenderSavedSceneVideoInput,
} from "./types";

/**
 * Clear persisted video for one Short scene (omit scene.video).
 * Persist first, then best-effort ImageKit delete — never delete while the
 * bundle still references the URL (avoids compose Download failed 403).
 */
export async function clearYouTubeShortSavedSceneVideo(
  input: RenderSavedSceneVideoInput,
  deps: Pick<RenderSavedSceneVideoDeps, "deleteSceneVideo"> = {}
): Promise<ClearSavedSceneVideoResult> {
  const resolved = await resolveLockedShortScene({
    atomId: input.atomId,
    sceneId: input.sceneId,
    companyIdHint: input.companyIdHint,
    formatId: input.formatId,
    codePrefix: "short_video",
    featureLabel: "scene video",
    lockedAction: "clearing video",
  });
  if (!resolved.ok) return resolved;

  const { atomId, sceneId, bundle, shortPkg, scene } = resolved.resolved;

  const inFlight = checkInFlight(scene.video, "video");
  if (!inFlight.ok) {
    return {
      ok: false,
      status: inFlight.status,
      error:
        inFlight.kind === "conflict"
          ? "Video generation is still running — wait or retry before clearing"
          : inFlight.error,
      code:
        inFlight.kind === "conflict"
          ? "short_video.already_running"
          : inFlight.code,
      bundle,
    };
  }

  const priorFileId = scene.video?.storageFileId?.trim() || "";

  const { bundle: nextBundle } = await persistShortPackageMutation({
    atomId: bundle.atomId,
    atomRevision: bundle.atomRevision,
    expectedStudioGeneration: readStudioGeneration(shortPkg),
    sceneId,
    mutate: (latest) => withoutSceneVideo(latest, sceneId),
  });

  let storageDeleteAttempted = false;
  let storageDeleteOk: boolean | null = null;
  if (priorFileId) {
    storageDeleteAttempted = true;
    const runDelete = deps.deleteSceneVideo ?? deleteSceneVideoFromImageKit;
    const deleted = await runDelete(priorFileId);
    storageDeleteOk = deleted.ok;
  }

  return {
    ok: true,
    status: 200,
    atomId,
    sceneId,
    bundle: nextBundle,
    message: "Video cleared",
    storageDeleteAttempted,
    storageDeleteOk,
  };
}
