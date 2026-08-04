import type {
  ContentFormatId,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio";

import {
  editsFromPackage,
  sceneEditsFromPackage,
  shortHasDurableEdits,
} from "./package-edit-helpers";
import type {
  FormatEdits,
  SceneEditFields,
  StudioPromptMode,
} from "./types";
import type {
  FetchAtomResult,
  FetchBundleResult,
} from "./studio-production-api";

export type AtomFetchRecord = {
  forAtomId: string;
  requestId: number;
  result: FetchAtomResult;
};

export type BundleFetchRecord = {
  forAtomId: string;
  requestId: number;
  result: FetchBundleResult;
};

let lastStudioTraceId = "";

export function newStudioTraceId(prefix = "studio"): string {
  lastStudioTraceId = `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
  return lastStudioTraceId;
}

export function getStudioTraceId(): string {
  return lastStudioTraceId || newStudioTraceId();
}

/** Temporary structured debug trace (session f7b727). Lengths/IDs only. */
export function studioAgentLog(
  hypothesisId: string,
  location: string,
  message: string,
  data: Record<string, unknown>
): void {
  // #region agent log
  const payload = {
    sessionId: "f7b727",
    runId: "post-fix",
    hypothesisId,
    location,
    message,
    data: { traceId: getStudioTraceId(), ...data },
    timestamp: Date.now(),
  };
  // Browser console fallback when ingest server is down.
  console.info("[DBG_f7b727]", payload.message, payload.data);
  fetch("http://127.0.0.1:7465/ingest/d9c5d068-6641-4af2-9e8b-d9bdaba67c60", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Debug-Session-Id": "f7b727",
    },
    body: JSON.stringify(payload),
  }).catch(() => {});
  // #endregion
}

export function studioFieldLens(fields: {
  visualPrompt?: string;
  narration?: string;
  onScreenText?: string;
  motionPrompt?: string;
  voiceDirection?: string;
}): Record<string, number> {
  return {
    visualLength: (fields.visualPrompt ?? "").trim().length,
    narrationLength: (fields.narration ?? "").trim().length,
    onScreenTextLength: (fields.onScreenText ?? "").trim().length,
    motionLength: (fields.motionPrompt ?? "").trim().length,
    voiceDirectionLength: (fields.voiceDirection ?? "").trim().length,
  };
}

export function seedShortEditors(
  pkg: YouTubeShortFormatPackage,
  setEditsByFormat: (
    updater: (
      prev: Partial<Record<ContentFormatId, FormatEdits>>
    ) => Partial<Record<ContentFormatId, FormatEdits>>
  ) => void,
  setSceneEditsById: (
    value:
      | Record<string, SceneEditFields>
      | ((prev: Record<string, SceneEditFields>) => Record<string, SceneEditFields>)
  ) => void,
  setPromptModeState: (mode: StudioPromptMode) => void,
  setSelectedSceneId: (
    updater: (prev: string | null) => string | null
  ) => void,
  preferredSceneId?: string | null,
  seedReason = "applyReadyBundle"
) {
  const seeded = sceneEditsFromPackage(pkg);
  setEditsByFormat((prev) => ({
    ...prev,
    youtube_short: editsFromPackage(pkg),
  }));
  setSceneEditsById((prev) => {
    // #region agent log
    for (const [sceneId, local] of Object.entries(prev)) {
      const server = seeded[sceneId];
      const localLens = studioFieldLens(local);
      const serverLens = studioFieldLens(server ?? {});
      if (
        localLens.visualLength > 0 &&
        serverLens.visualLength === 0
      ) {
        studioAgentLog(
          "D",
          "seed-short-editors.ts:dirty-overwrite",
          "studio.bundle.dirty-draft-overwrite-warning",
          {
            reason: seedReason,
            sceneId,
            triggeringAction: seedReason,
            ...Object.fromEntries(
              Object.entries(localLens).map(([k, v]) => [`local_${k}`, v])
            ),
            ...Object.fromEntries(
              Object.entries(serverLens).map(([k, v]) => [`server_${k}`, v])
            ),
            sceneCount: pkg.scenes.length,
            durableEditsPresent: Boolean(pkg.durableEdits),
          }
        );
      }
    }
    const firstId = pkg.scenes[0]?.id;
    const firstSeeded = firstId ? seeded[firstId] : undefined;
    studioAgentLog(
      "D",
      "seed-short-editors.ts:seed-result",
      "studio.bundle.seed-result",
      {
        reason: seedReason,
        sceneCount: pkg.scenes.length,
        firstSceneId: firstId ?? null,
        durableEditsPresent: Boolean(pkg.durableEdits),
        ...studioFieldLens(firstSeeded ?? {}),
        localDirtySceneCount: Object.values(prev).filter(
          (s) => studioFieldLens(s).visualLength > 0
        ).length,
      }
    );
    // #endregion
    return seeded;
  });
  setPromptModeState(shortHasDurableEdits(pkg) ? "manual" : "generated");
  setSelectedSceneId((prev) => {
    if (preferredSceneId && pkg.scenes.some((s) => s.id === preferredSceneId)) {
      return preferredSceneId;
    }
    if (prev && pkg.scenes.some((s) => s.id === prev)) return prev;
    return pkg.scenes[0]?.id ?? null;
  });
}
