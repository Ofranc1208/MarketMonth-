import { deleteSceneVoiceFromImageKit } from "@/brain/render";

import { checkInFlight } from "../in-flight-guard";
import {
  persistShortPackageMutation,
  readStudioGeneration,
} from "../persist-short-package";
import { resolveLockedShortScene } from "../resolve-locked-short-scene";

import { withoutSceneVoice } from "./persist-scene-voice";
import type {
  ClearSavedSceneVoiceResult,
  RenderSavedSceneVoiceDeps,
  RenderSavedSceneVoiceInput,
} from "./types";

/**
 * Clear persisted voice for one Short scene (omit scene.voice).
 * Persist first, then best-effort ImageKit delete — never delete while the
 * bundle still references the URL (avoids compose Download failed 403).
 */
export async function clearYouTubeShortSavedSceneVoice(
  input: RenderSavedSceneVoiceInput,
  deps: Pick<RenderSavedSceneVoiceDeps, "deleteSceneVoice"> = {}
): Promise<ClearSavedSceneVoiceResult> {
  const resolved = await resolveLockedShortScene({
    atomId: input.atomId,
    sceneId: input.sceneId,
    companyIdHint: input.companyIdHint,
    formatId: input.formatId,
    codePrefix: "short_voice",
    featureLabel: "scene voice",
    lockedAction: "clearing voice",
  });
  if (!resolved.ok) return resolved;

  const { atomId, sceneId, bundle, shortPkg, scene } = resolved.resolved;

  const inFlight = checkInFlight(scene.voice, "voice");
  if (!inFlight.ok) {
    return {
      ok: false,
      status: inFlight.status,
      error:
        inFlight.kind === "conflict"
          ? "Voice generation is still running — wait or retry before clearing"
          : inFlight.error,
      code:
        inFlight.kind === "conflict"
          ? "short_voice.already_running"
          : inFlight.code,
      bundle,
    };
  }

  const priorFileId = scene.voice?.storageFileId?.trim() || "";

  const { bundle: nextBundle } = await persistShortPackageMutation({
    atomId: bundle.atomId,
    atomRevision: bundle.atomRevision,
    expectedStudioGeneration: readStudioGeneration(shortPkg),
    sceneId,
    mutate: (latest) => withoutSceneVoice(latest, sceneId),
  });

  let storageDeleteAttempted = false;
  let storageDeleteOk: boolean | null = null;
  if (priorFileId) {
    storageDeleteAttempted = true;
    const runDelete = deps.deleteSceneVoice ?? deleteSceneVoiceFromImageKit;
    const deleted = await runDelete(priorFileId);
    storageDeleteOk = deleted.ok;
  }

  return {
    ok: true,
    status: 200,
    atomId,
    sceneId,
    bundle: nextBundle,
    message: "Voice cleared",
    storageDeleteAttempted,
    storageDeleteOk,
  };
}
