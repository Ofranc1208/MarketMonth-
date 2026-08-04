import { appendFileSync } from "node:fs";
import { join } from "node:path";

import type { ContentAtom } from "@/brain/atom";
import type { AtomValidationReport } from "@/brain/atom/validate/types";
import {
  loadLatestProductionBundle,
  loadProductionBundle,
  saveProductionBundle,
} from "@/brain/content-studio/bundle-store";
import type {
  ContentProductionBundle,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";
import { getFormat } from "@/brain/content-studio/platform-registry";
import { createAtomRepository } from "@/brain/store";

import { applyAssetStaleRules } from "./asset-stale-rules";
import {
  applyDurableEditsToShortPackage,
  resetShortPackageToGeneratedBaseline,
  resetShortSceneToGeneratedBaseline,
} from "./durable-edits";
import {
  nextStudioGeneration,
  resetShortPackageToCleanSlate,
} from "./reset-clean-slate";
import {
  packageMutationLockKey,
  withRenderStepLock,
} from "./render-step-lock";
import { applyShortSceneStructureAction } from "./scene-structure";
import { formatPackageToYouTubeShortDraft } from "./to-youtube-short-draft";
import { validateShortFormatPackage } from "./validate-format-package";
import {
  youtubeShortDurableEditsSchema,
  youtubeShortSceneStructureActionSchema,
  type YouTubeShortDraft,
  type YouTubeShortDurableEdits,
  type YouTubeShortSceneStructureAction,
} from "./youtube-short-draft";

export type PatchShortEditsInput = {
  atomId: string;
  companyIdHint?: string;
  edits?: YouTubeShortDurableEdits;
  /** When true, clear all package-level and scene-level durable overrides. */
  resetToGenerated?: boolean;
  /** When set, remove only that scene's sparse override entry. */
  resetSceneId?: string;
  /** Manual scene count / add / remove (mutually exclusive action). */
  sceneStructure?: YouTubeShortSceneStructureAction;
  /** Blank Manual testing slate (mutually exclusive). */
  resetCleanSlate?: boolean;
  /**
   * Optional CAS: when set, reject if the loaded package generation differs
   * (blocks stale PATCH after Reset Studio). Omit for fire-and-forget clients.
   */
  expectedStudioGeneration?: number;
};

export type PatchShortEditsResult =
  | {
      ok: true;
      bundle: ContentProductionBundle;
      package: YouTubeShortFormatPackage;
      draft: YouTubeShortDraft;
      atom: ContentAtom;
      validationReport: AtomValidationReport | null;
      recordRevision: number;
      selectedSceneIdHint?: string;
    }
  | { ok: false; error: string; status: number };

/**
 * PATCH durable edits / scene structure into the Short package inside the
 * existing production bundle.
 */
export async function patchYouTubeShortDurableEdits(
  input: PatchShortEditsInput
): Promise<PatchShortEditsResult> {
  const atomId = input.atomId.trim();
  if (!atomId) {
    return { ok: false, error: "atomId is required", status: 400 };
  }

  return withRenderStepLock(packageMutationLockKey(atomId), () =>
    patchYouTubeShortDurableEditsLocked(input, atomId)
  );
}

async function patchYouTubeShortDurableEditsLocked(
  input: PatchShortEditsInput,
  atomId: string
): Promise<PatchShortEditsResult> {
  const stored = await createAtomRepository().findLatestByAtomId(atomId);
  if (!stored) {
    return { ok: false, error: "Atom not found", status: 404 };
  }

  if (
    input.companyIdHint &&
    stored.company_id.trim().toLowerCase() !==
      input.companyIdHint.trim().toLowerCase()
  ) {
    return { ok: false, error: "Atom not found", status: 404 };
  }

  if (stored.atom.approvalStatus !== "locked") {
    return {
      ok: false,
      error: `Atom must be locked before editing packages (approvalStatus=${stored.atom.approvalStatus})`,
      status: 422,
    };
  }

  const atomRevision = stored.record_revision;
  const bundle =
    loadProductionBundle(stored.atom.atom_id, atomRevision) ??
    loadLatestProductionBundle(stored.atom.atom_id);

  if (!bundle || bundle.atomRevision !== atomRevision) {
    return {
      ok: false,
      error: "No production bundle for this atom revision — produce first",
      status: 404,
    };
  }

  const shortPkg = bundle.packages.find(
    (p): p is YouTubeShortFormatPackage => p.formatId === "youtube_short"
  );
  if (!shortPkg) {
    return {
      ok: false,
      error: "Bundle has no youtube_short package",
      status: 404,
    };
  }

  if (
    typeof input.expectedStudioGeneration === "number" &&
    Number.isFinite(input.expectedStudioGeneration)
  ) {
    const current =
      typeof shortPkg.studioGeneration === "number" &&
      Number.isFinite(shortPkg.studioGeneration)
        ? Math.floor(shortPkg.studioGeneration)
        : 0;
    const expected = Math.floor(input.expectedStudioGeneration);
    if (current !== expected) {
      return {
        ok: false,
        error:
          "Studio package was reset or restructured — reload and retry your edit",
        status: 409,
      };
    }
  }

  const resetSceneId = input.resetSceneId?.trim();
  const hasStructure = input.sceneStructure != null;
  const hasEdits = input.edits != null;
  const actionCount = [
    Boolean(input.resetToGenerated),
    Boolean(resetSceneId),
    hasStructure,
    hasEdits,
    Boolean(input.resetCleanSlate),
  ].filter(Boolean).length;

  if (actionCount !== 1) {
    return {
      ok: false,
      error:
        "Provide exactly one of edits, resetToGenerated, resetSceneId, sceneStructure, or resetCleanSlate",
      status: 400,
    };
  }

  let nextPkg: YouTubeShortFormatPackage;
  let selectedSceneIdHint: string | undefined;

  if (input.resetCleanSlate) {
    const wiped = resetShortPackageToCleanSlate(shortPkg);
    nextPkg = wiped.package;
    selectedSceneIdHint = wiped.selectedSceneIdHint;
  } else if (input.resetToGenerated) {
    nextPkg = applyAssetStaleRules(
      shortPkg,
      resetShortPackageToGeneratedBaseline(shortPkg)
    );
  } else if (resetSceneId) {
    if (!shortPkg.scenes.some((s) => s.id === resetSceneId)) {
      return {
        ok: false,
        error: `Unknown scene id: ${resetSceneId}`,
        status: 400,
      };
    }
    nextPkg = applyAssetStaleRules(
      shortPkg,
      resetShortSceneToGeneratedBaseline(shortPkg, resetSceneId)
    );
  } else if (hasStructure) {
    const parsedStructure = youtubeShortSceneStructureActionSchema.safeParse(
      input.sceneStructure
    );
    if (!parsedStructure.success) {
      return { ok: false, error: "Invalid sceneStructure payload", status: 400 };
    }
    const structured = applyShortSceneStructureAction(
      shortPkg,
      parsedStructure.data
    );
    if (!structured.ok) {
      return { ok: false, error: structured.error, status: 400 };
    }
    // Structure changes invalidate finalShort and bump studioGeneration.
    nextPkg = applyAssetStaleRules(shortPkg, {
      ...structured.package,
      studioGeneration: nextStudioGeneration(shortPkg),
    });
    selectedSceneIdHint = structured.selectedSceneIdHint;
  } else {
    if (!input.edits) {
      return { ok: false, error: "edits are required", status: 400 };
    }
    const parsed = youtubeShortDurableEditsSchema.safeParse(input.edits);
    if (!parsed.success) {
      return { ok: false, error: "Invalid edits payload", status: 400 };
    }
    nextPkg = applyDurableEditsToShortPackage(shortPkg, parsed.data);
    nextPkg = applyAssetStaleRules(shortPkg, nextPkg);
  }

  const format = getFormat("youtube_short");
  if (!format) {
    return { ok: false, error: "youtube_short format missing", status: 500 };
  }

  // #region agent log
  {
    type SceneIn = {
      visualPrompt?: string;
      narration?: string;
      onScreenText?: string;
      motionPrompt?: string;
      characterId?: string;
    };
    const incomingScenes = (input.edits?.scenes ?? {}) as Record<
      string,
      SceneIn
    >;
    const incomingIds = Object.keys(incomingScenes);
    let sampleId = incomingIds[0] ?? nextPkg.scenes[0]?.id;
    let maxIncomingVisual = 0;
    for (const id of incomingIds) {
      const len = (incomingScenes[id]?.visualPrompt ?? "").trim().length;
      if (len > maxIncomingVisual) {
        maxIncomingVisual = len;
        sampleId = id;
      }
    }
    const incomingSample = sampleId ? incomingScenes[sampleId] : undefined;
    const mergedSample = nextPkg.scenes.find((s) => s.id === sampleId);
    const perScene = incomingIds.map((id) => ({
      id,
      keys: Object.keys(incomingScenes[id] ?? {}),
      v: (incomingScenes[id]?.visualPrompt ?? "").trim().length,
      n: (incomingScenes[id]?.narration ?? "").trim().length,
      hasChar: Boolean(incomingScenes[id]?.characterId),
    }));
    const payload = {
      sessionId: "f7b727",
      runId: "post-fix",
      hypothesisId: "C",
      location: "patch-durable-edits.ts:merge-result",
      message: "studio.patch.merge-result",
      data: {
        atomId,
        atomRevision,
        action: input.resetCleanSlate
          ? "resetCleanSlate"
          : input.resetToGenerated
            ? "resetToGenerated"
            : input.resetSceneId
              ? "resetSceneId"
              : input.sceneStructure
                ? "sceneStructure"
                : "edits",
        incomingSceneIds: incomingIds,
        hasPrimaryCharacter: Boolean(input.edits?.primaryCharacter),
        sampleSceneId: sampleId ?? null,
        incomingKeys: incomingSample ? Object.keys(incomingSample) : [],
        maxIncomingVisualLength: maxIncomingVisual,
        incomingVisualLength: (incomingSample?.visualPrompt ?? "").trim()
          .length,
        incomingNarrationLength: (incomingSample?.narration ?? "").trim()
          .length,
        incomingHasCharacterId: Boolean(incomingSample?.characterId),
        mergeVisualLength: (mergedSample?.visualPrompt ?? "").trim().length,
        mergeNarrationLength: (mergedSample?.narration ?? "").trim().length,
        mergeOstLength: (mergedSample?.onScreenText ?? "").trim().length,
        sceneCount: nextPkg.scenes.length,
        durableEditsSceneCount: Object.keys(
          nextPkg.durableEdits?.scenes ?? {}
        ).length,
        perScene,
      },
      timestamp: Date.now(),
    };
    const logLine = JSON.stringify(payload);
    // Visible in `npm run dev` terminal when file ingest is unavailable.
    console.info("[DBG_f7b727]", logLine);
    fetch("http://127.0.0.1:7465/ingest/d9c5d068-6641-4af2-9e8b-d9bdaba67c60", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Debug-Session-Id": "f7b727",
      },
      body: logLine,
    }).catch(() => {});
    try {
      appendFileSync(
        join(process.cwd(), "debug-f7b727.log"),
        `${logLine}\n`,
        "utf8"
      );
    } catch (err) {
      console.info(
        "[DBG_f7b727] file-write-failed",
        err instanceof Error ? err.message : String(err)
      );
    }
  }
  // #endregion

  const validationErrors = validateShortFormatPackage(
    nextPkg,
    stored.atom,
    atomRevision
  );
  if (validationErrors.length > 0) {
    return {
      ok: false,
      error: validationErrors.join("; "),
      status: 422,
    };
  }

  const now = new Date().toISOString();
  const nextBundle: ContentProductionBundle = {
    ...bundle,
    packages: bundle.packages.map((p) =>
      p.formatId === "youtube_short" ? nextPkg : p
    ),
    updatedAt: now,
  };

  try {
    await saveProductionBundle(nextBundle);
  } catch {
    return {
      ok: false,
      error: "Failed to persist production bundle",
      status: 500,
    };
  }

  // #region agent log
  {
    const sample = nextPkg.scenes[0];
    fetch("http://127.0.0.1:7465/ingest/d9c5d068-6641-4af2-9e8b-d9bdaba67c60", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Debug-Session-Id": "f7b727",
      },
      body: JSON.stringify({
        sessionId: "f7b727",
        hypothesisId: "C",
        location: "patch-durable-edits.ts:persisted",
        message: "studio.patch.persisted",
        data: {
          atomId,
          atomRevision,
          sceneCount: nextPkg.scenes.length,
          responseVisualLength: (sample?.visualPrompt ?? "").trim().length,
          responseNarrationLength: (sample?.narration ?? "").trim().length,
          responseOstLength: (sample?.onScreenText ?? "").trim().length,
          durableEditsPresent: Boolean(nextPkg.durableEdits),
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
  }
  // #endregion

  return {
    ok: true,
    bundle: nextBundle,
    package: nextPkg,
    draft: formatPackageToYouTubeShortDraft(nextPkg),
    atom: stored.atom,
    validationReport: stored.validation_report ?? null,
    recordRevision: atomRevision,
    selectedSceneIdHint,
  };
}
