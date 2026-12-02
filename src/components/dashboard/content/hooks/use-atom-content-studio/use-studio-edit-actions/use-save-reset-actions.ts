import { useCallback } from "react";

import type { ContentFormatPackage } from "@/brain/content-studio";

import {
  buildScenePatches,
  draftToPrimaryCharacter,
  editsFromPackage,
  ensureCharacterId,
  isShortPackage,
  mergeScenePatchMaps,
  primaryCharacterChanged,
  resolveGlobalVisualStyle,
  type ScenePatch,
} from "../package-edit-helpers";
import {
  newStudioTraceId,
  studioAgentLog,
  studioFieldLens,
} from "../seed-short-editors";
import { patchShortDurableEdits } from "../studio-production-api";
import type { FormatEdits, PrimaryCharacterDraft } from "../types";

import type { StudioEditActionsDeps } from "./types";

type SaveResetDeps = Pick<
  StudioEditActionsDeps,
  | "atomState"
  | "formatId"
  | "setEditsByFormat"
  | "sceneEditsById"
  | "selectedSceneId"
  | "promptMode"
  | "setPromptModeState"
  | "setSaveLabel"
  | "applyReadyBundle"
> & {
  activePackage: ContentFormatPackage | null;
  edits: FormatEdits;
};

export function useSaveResetActions({
  atomState,
  formatId,
  activePackage,
  edits,
  setEditsByFormat,
  sceneEditsById,
  selectedSceneId,
  promptMode,
  setPromptModeState,
  setSaveLabel,
  applyReadyBundle,
}: SaveResetDeps) {
  const saveEdits = useCallback(async () => {
    if (atomState.status !== "ready") return;
    if (formatId !== "youtube_short") {
      setSaveLabel("Video edits not persisted yet");
      return;
    }
    if (promptMode !== "manual") {
      setSaveLabel("Switch to Manual to edit");
      return;
    }
    if (!activePackage || !isShortPackage(activePackage)) return;

    const scenePatches = buildScenePatches(activePackage, sceneEditsById);
    const styleBase = resolveGlobalVisualStyle(activePackage);
    const styleChanged = edits.globalVisualStyle !== styleBase;
    const characterDirty = primaryCharacterChanged(
      edits.primaryCharacter,
      activePackage
    );
    const savedNarrator = activePackage.durableEdits?.narratorVoice ?? "";
    const narratorChanged = edits.narratorVoice.trim() !== savedNarrator;
    const hasScenes = Object.keys(scenePatches).length > 0;
    const selectedLocal = activePackage.scenes[0]
      ? sceneEditsById[activePackage.scenes[0].id]
      : undefined;
    // Prefer logging the first dirty scene patch lengths.
    const firstPatchId = Object.keys(scenePatches)[0];
    const firstPatch = firstPatchId ? scenePatches[firstPatchId] : undefined;
    const firstLocal = firstPatchId
      ? sceneEditsById[firstPatchId]
      : selectedLocal;
    // #region agent log
    newStudioTraceId("save");
    studioAgentLog(
      "B",
      "use-save-reset-actions.ts:saveEdits-build",
      "studio.save.build-payload",
      {
        action: "saveDraft",
        atomId: atomState.atom.atom_id,
        atomRevision: activePackage.atomRevision,
        promptMode,
        dirtySceneIds: Object.keys(scenePatches),
        hasScenes,
        characterDirty,
        styleChanged,
        characterPresent: Boolean(edits.primaryCharacter?.name?.trim()),
        characterId: edits.primaryCharacter?.id ?? null,
        localSceneCount: Object.keys(sceneEditsById).length,
        ...studioFieldLens(firstLocal ?? {}),
        patchVisualLength: (firstPatch?.visualPrompt ?? "").trim().length,
        patchNarrationLength: (firstPatch?.narration ?? "").trim().length,
        patchOstLength: (firstPatch?.onScreenText ?? "").trim().length,
        patchMotionLength: (firstPatch?.motionPrompt ?? "").trim().length,
      }
    );
    // #endregion
    if (!hasScenes && !styleChanged && !characterDirty && !narratorChanged) {
      setSaveLabel("Save draft");
      return;
    }

    let characterPayload = edits.primaryCharacter;
    if (characterDirty) {
      characterPayload = ensureCharacterId(edits.primaryCharacter);
    }
    const primaryCharacter = characterDirty
      ? draftToPrimaryCharacter({
          ...characterPayload,
          updatedAt: new Date().toISOString(),
        })
      : undefined;

    // Scene patches already carry each scene's own characterId (set by a pasted
    // CHARACTER block or the scene control), so saving never links every scene.
    const mergedScenes = scenePatches;
    const hasMergedScenes = Object.keys(mergedScenes).length > 0;
    const mergedSampleId = firstPatchId ?? Object.keys(mergedScenes)[0];
    const mergedSample = mergedSampleId
      ? mergedScenes[mergedSampleId]
      : undefined;

    setSaveLabel("Saving…");
    try {
      // #region agent log
      studioAgentLog(
        "B",
        "use-save-reset-actions.ts:saveEdits-request",
        "studio.save.request",
        {
          action: "saveDraft",
          hasMergedScenes,
          mergedSceneIds: Object.keys(mergedScenes),
          sendsPrimaryCharacter: Boolean(primaryCharacter),
          sendsStyle: styleChanged,
          mergeBugFixed: true,
          patchVisualBeforeLink: (firstPatch?.visualPrompt ?? "").trim()
            .length,
          mergedVisualLength: (mergedSample?.visualPrompt ?? "").trim().length,
          mergedHasCharacterId: Boolean(mergedSample?.characterId),
          ...studioFieldLens({
            visualPrompt: mergedSample?.visualPrompt,
            narration: mergedSample?.narration,
            onScreenText: mergedSample?.onScreenText,
            motionPrompt: mergedSample?.motionPrompt,
            voiceDirection: mergedSample?.voiceDirection,
          }),
        }
      );
      // #endregion
      const result = await patchShortDurableEdits({
        atomId: atomState.atom.atom_id,
        edits: {
          ...(hasMergedScenes ? { scenes: mergedScenes } : {}),
          ...(styleChanged
            ? { globalVisualStyle: edits.globalVisualStyle }
            : {}),
          ...(primaryCharacter ? { primaryCharacter } : {}),
          ...(narratorChanged
            ? { narratorVoice: edits.narratorVoice.trim() }
            : {}),
        },
        ...(typeof activePackage.studioGeneration === "number"
          ? { expectedStudioGeneration: activePackage.studioGeneration }
          : {}),
      });
      if (!result.ok) {
        setSaveLabel(result.error);
        return;
      }
      // #region agent log
      const short = result.bundle.packages.find(
        (p) => p.formatId === "youtube_short"
      );
      const respScene =
        (mergedSampleId &&
          short?.scenes.find((s) => s.id === mergedSampleId)) ||
        short?.scenes[0];
      studioAgentLog(
        "C",
        "use-save-reset-actions.ts:saveEdits-response",
        "studio.save.response-bundle",
        {
          action: "saveDraft",
          responseOk: true,
          sceneCount: short?.scenes.length ?? 0,
          durableEditsPresent: Boolean(
            short && "durableEdits" in short && short.durableEdits
          ),
          ...studioFieldLens(respScene ?? {}),
        }
      );
      // #endregion
      applyReadyBundle(result.bundle);
      setPromptModeState("manual");
      setSaveLabel("Saved");
    } catch {
      setSaveLabel("Save failed");
    }
  }, [
    activePackage,
    applyReadyBundle,
    atomState,
    edits.globalVisualStyle,
    edits.narratorVoice,
    edits.primaryCharacter,
    formatId,
    promptMode,
    sceneEditsById,
    setPromptModeState,
    setSaveLabel,
  ]);

  const saveCharacter = useCallback(
    async (draftOverride?: PrimaryCharacterDraft) => {
      if (atomState.status !== "ready") return false;
      if (formatId !== "youtube_short" || promptMode !== "manual") return false;
      if (!activePackage || !isShortPackage(activePackage)) return false;

      const source = draftOverride ?? edits.primaryCharacter;
      const ensured = ensureCharacterId(source);
      if (draftOverride) {
        setEditsByFormat((prev) => ({
          ...prev,
          youtube_short: {
            ...(prev.youtube_short ?? editsFromPackage(activePackage)),
            primaryCharacter: ensured,
          },
        }));
      }
      const primaryCharacter = draftToPrimaryCharacter({
        ...ensured,
        updatedAt: new Date().toISOString(),
      });
      if (!primaryCharacter?.id) {
        setSaveLabel("Add character name or identity before saving");
        return false;
      }

      // Saving a character links the scene you are on — not every scene. Other
      // scenes opt in via a pasted CHARACTER block or the scene control.
      const linkPatches: Record<string, ScenePatch> =
        selectedSceneId &&
        activePackage.scenes.some((s) => s.id === selectedSceneId)
          ? { [selectedSceneId]: { characterId: primaryCharacter.id } }
          : {};
      // Persist any dirty scene drafts with Character so reseed cannot wipe Fill.
      const scenePatches = buildScenePatches(activePackage, sceneEditsById);
      const mergedScenes = mergeScenePatchMaps(scenePatches, linkPatches);

      setSaveLabel("Saving character…");
      try {
        // #region agent log
        newStudioTraceId("saveChar");
        const sampleId = Object.keys(mergedScenes)[0];
        const sample = sampleId ? mergedScenes[sampleId] : undefined;
        studioAgentLog(
          "B",
          "use-save-reset-actions.ts:saveCharacter",
          "studio.save.request",
          {
            action: "saveCharacter",
            atomId: atomState.atom.atom_id,
            characterId: primaryCharacter.id,
            linkPatchSceneIds: Object.keys(linkPatches),
            dirtySceneIds: Object.keys(scenePatches),
            mergedSceneIds: Object.keys(mergedScenes),
            sendsScenePromptFields: Object.keys(scenePatches).length > 0,
            mergedVisualLength: (sample?.visualPrompt ?? "").trim().length,
          }
        );
        // #endregion
        const result = await patchShortDurableEdits({
          atomId: atomState.atom.atom_id,
          edits: {
            primaryCharacter,
            ...(Object.keys(mergedScenes).length > 0
              ? { scenes: mergedScenes }
              : {}),
          },
          ...(typeof activePackage.studioGeneration === "number"
            ? { expectedStudioGeneration: activePackage.studioGeneration }
            : {}),
        });
        if (!result.ok) {
          setSaveLabel(result.error);
          return false;
        }
        applyReadyBundle(result.bundle);
        setPromptModeState("manual");
        setSaveLabel("Character saved");
        return true;
      } catch {
        setSaveLabel("Save failed");
        return false;
      }
    },
    [
      activePackage,
      applyReadyBundle,
      atomState,
      edits.primaryCharacter,
      formatId,
      promptMode,
      sceneEditsById,
      selectedSceneId,
      setEditsByFormat,
      setPromptModeState,
      setSaveLabel,
    ]
  );

  const resetEdits = useCallback(async () => {
    if (atomState.status !== "ready" || !activePackage) return;
    if (formatId !== "youtube_short") {
      setEditsByFormat((prev) => ({
        ...prev,
        [formatId]: editsFromPackage(activePackage),
      }));
      setSaveLabel("Save draft");
      return;
    }
    setSaveLabel("Resetting…");
    try {
      const result = await patchShortDurableEdits({
        atomId: atomState.atom.atom_id,
        resetToGenerated: true,
      });
      if (!result.ok) {
        setSaveLabel(result.error);
        return;
      }
      applyReadyBundle(result.bundle);
      setPromptModeState("generated");
      setSaveLabel("Save draft");
    } catch {
      setSaveLabel("Reset failed");
    }
  }, [
    activePackage,
    applyReadyBundle,
    atomState,
    formatId,
    setEditsByFormat,
    setPromptModeState,
    setSaveLabel,
  ]);

  return { saveEdits, saveCharacter, resetEdits };
}
