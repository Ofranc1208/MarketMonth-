import { useCallback } from "react";

import {
  headlinesFromIngestExtract,
  type ContentFormatPackage,
} from "@/brain/content-studio";

import {
  baselineSceneFields,
  characterDraftIsEmpty,
  characterHintConflicts,
  editsFromPackage,
  ensureCharacterId,
  isShortPackage,
  mergeCharacterHint,
  sceneFieldsFromScene,
} from "../package-edit-helpers";
import {
  getStudioTraceId,
  newStudioTraceId,
  studioAgentLog,
  studioFieldLens,
} from "../seed-short-editors";
import { ingestScenePromptRequest } from "../studio-production-api";
import {
  EMPTY_EDITS,
  EMPTY_SCENE,
  type FormatEdits,
  type SceneEditFields,
  type StudioPromptMode,
} from "../types";

import type { StudioEditActionsDeps } from "./types";

export type SceneIngestResult =
  /** notice = fill succeeded, but something needs the user's attention. */
  | { ok: true; notice?: string }
  | { ok: false; error: string };

type SceneIngestDeps = Pick<
  StudioEditActionsDeps,
  | "atomState"
  | "formatId"
  | "selectedSceneId"
  | "setSceneEditsById"
  | "setEditsByFormat"
  | "setSaveLabel"
  | "setIngestBusy"
  | "setIngestError"
> & {
  promptMode: StudioPromptMode;
  activePackage: ContentFormatPackage | null;
  edits: FormatEdits;
};

function failIngest(
  setIngestError: (error: string | null) => void,
  error: string
): SceneIngestResult {
  setIngestError(error);
  return { ok: false, error };
}

export function useSceneIngestActions({
  atomState,
  formatId,
  promptMode,
  selectedSceneId,
  activePackage,
  edits,
  setSceneEditsById,
  setEditsByFormat,
  setSaveLabel,
  setIngestBusy,
  setIngestError,
}: SceneIngestDeps) {
  const applyExtractedToSelectedScene = useCallback(
    (extracted: SceneEditFields) => {
      if (!selectedSceneId) return;
      setSceneEditsById((prev) => {
        const prior = prev[selectedSceneId] ?? EMPTY_SCENE;
        const nextOst = extracted.onScreenText.trim()
          ? extracted.onScreenText
          : prior.onScreenText;
        const nextMotion = extracted.motionPrompt.trim()
          ? extracted.motionPrompt
          : prior.motionPrompt;
        const nextVoiceDirection = extracted.voiceDirection.trim()
          ? extracted.voiceDirection
          : prior.voiceDirection;
        return {
          ...prev,
          [selectedSceneId]: {
            visualPrompt: extracted.visualPrompt,
            narration: extracted.narration,
            voiceDirection: nextVoiceDirection,
            onScreenText: nextOst,
            ostAppearAfterSeconds: prior.ostAppearAfterSeconds,
            ostHideAtSeconds: prior.ostHideAtSeconds,
            ostTitleColor: prior.ostTitleColor,
            ostTitleColorHex: prior.ostTitleColorHex,
            ostHeadlines: headlinesFromIngestExtract(nextOst, prior.ostHeadlines),
            motionPrompt: nextMotion,
            assetType: extracted.assetType,
            characterId: prior.characterId,
            narratorVoice: prior.narratorVoice,
          },
        };
      });
      setSaveLabel("Unsaved changes");
      setIngestError(null);
    },
    [selectedSceneId, setIngestError, setSaveLabel, setSceneEditsById]
  );

  const startFromGeneratedScene = useCallback(() => {
    if (
      formatId !== "youtube_short" ||
      promptMode !== "manual" ||
      !selectedSceneId ||
      !activePackage ||
      !isShortPackage(activePackage)
    ) {
      return;
    }
    const fields = baselineSceneFields(activePackage, selectedSceneId);
    const scene = activePackage.scenes.find((s) => s.id === selectedSceneId);
    const current = scene ? sceneFieldsFromScene(scene) : EMPTY_SCENE;
    setSceneEditsById((prev) => ({
      ...prev,
      [selectedSceneId]: fields,
    }));
    const changed =
      fields.visualPrompt !== current.visualPrompt ||
      fields.narration !== current.narration ||
      fields.voiceDirection !== current.voiceDirection ||
      fields.onScreenText !== current.onScreenText ||
      fields.motionPrompt !== current.motionPrompt ||
      fields.assetType !== current.assetType ||
      fields.characterId !== current.characterId;
    setSaveLabel(changed ? "Unsaved changes" : "Save draft");
  }, [
    activePackage,
    formatId,
    promptMode,
    selectedSceneId,
    setSaveLabel,
    setSceneEditsById,
  ]);

  const ingestScenePrompt = useCallback(
    async (prompt: string): Promise<SceneIngestResult> => {
      const traceId = newStudioTraceId("ingest");
      // #region agent log
      studioAgentLog("A", "use-scene-ingest-actions.ts:start", "studio.ingest.start", {
        traceId,
        atomId:
          atomState.status === "ready" ? atomState.atom.atom_id : null,
        selectedSceneId,
        promptMode,
        inputLength: prompt.length,
        sceneIds: activePackage?.scenes.map((s) => s.id) ?? [],
      });
      // #endregion
      if (atomState.status !== "ready") {
        return failIngest(setIngestError, "Atom is not ready — reload Studio");
      }
      if (formatId !== "youtube_short" || promptMode !== "manual") {
        return failIngest(
          setIngestError,
          "Paste Prompt only works in Manual Short mode"
        );
      }
      if (!selectedSceneId) {
        return failIngest(setIngestError, "Select a scene before filling");
      }

      setIngestBusy(true);
      setIngestError(null);
      try {
        const result = await ingestScenePromptRequest({
          atomId: atomState.atom.atom_id,
          sceneId: selectedSceneId,
          prompt,
        });
        if (!result.ok) {
          // #region agent log
          studioAgentLog(
            "A",
            "use-scene-ingest-actions.ts:response-fail",
            "studio.ingest.response",
            { traceId: getStudioTraceId(), responseOk: false }
          );
          // #endregion
          return failIngest(
            setIngestError,
            result.error || "Could not fill scene"
          );
        }
        const parsedLens = studioFieldLens({
          visualPrompt: result.extracted.visualPrompt,
          narration: result.extracted.narration,
          onScreenText: result.extracted.onScreenText ?? "",
          motionPrompt: result.extracted.motionPrompt ?? "",
          voiceDirection: result.extracted.voiceDirection ?? "",
        });
        // #region agent log
        studioAgentLog(
          "A",
          "use-scene-ingest-actions.ts:response-ok",
          "studio.ingest.response",
          {
            responseOk: true,
            parsedCharacterPresent: Boolean(result.character),
            parsedCharacterName: result.character?.name ?? null,
            assetType: result.extracted.assetType,
            ...parsedLens,
          }
        );
        // #endregion
        // A pasted CHARACTER block means "the character is in this scene": it
        // links this scene to the Short's one profile. The profile itself is
        // only seeded when still empty — rewriting a saved profile would mark
        // every other scene's approved assets stale, so that needs consent.
        const hint = result.character;
        const priorProfile = edits.primaryCharacter;
        const profileEmpty = characterDraftIsEmpty(priorProfile);
        const conflicts =
          !profileEmpty && characterHintConflicts(priorProfile, hint);
        const nextProfile = hint
          ? ensureCharacterId(
              profileEmpty ? mergeCharacterHint(priorProfile, hint) : priorProfile
            )
          : priorProfile;
        const applied: SceneEditFields = {
          visualPrompt: result.extracted.visualPrompt,
          narration: result.extracted.narration,
          voiceDirection: result.extracted.voiceDirection ?? "",
          onScreenText: result.extracted.onScreenText ?? "",
          ostAppearAfterSeconds: null,
          ostHideAtSeconds: null,
          ostTitleColor: "sage",
          ostTitleColorHex: null,
          ostHeadlines: headlinesFromIngestExtract(
            result.extracted.onScreenText ?? "",
            EMPTY_SCENE.ostHeadlines
          ),
          motionPrompt: result.extracted.motionPrompt ?? "",
          assetType:
            result.extracted.assetType === "video" ? "video" : "image",
          // Empty keeps the scene's prior link (applyExtracted preserves it).
          characterId: hint ? nextProfile.id : "",
          narratorVoice: "",
        };
        // #region agent log
        studioAgentLog(
          "A",
          "use-scene-ingest-actions.ts:apply-before",
          "studio.ingest.apply.before",
          { selectedSceneId, ...studioFieldLens(applied) }
        );
        // #endregion
        applyExtractedToSelectedScene(applied);
        if (hint) {
          setEditsByFormat((prev) => ({
            ...prev,
            [formatId]: {
              ...(prev[formatId] ??
                (activePackage ? editsFromPackage(activePackage) : EMPTY_EDITS)),
              primaryCharacter: nextProfile,
            },
          }));
        }
        // #region agent log
        studioAgentLog(
          "A",
          "use-scene-ingest-actions.ts:apply-after",
          "studio.ingest.apply.after",
          {
            selectedSceneId,
            appliedLens: studioFieldLens(applied),
            responseVisualLength: parsedLens.visualLength,
            localApplyWouldBeZero:
              parsedLens.visualLength > 0 &&
              studioFieldLens(applied).visualLength === 0,
          }
        );
        // #endregion
        setSaveLabel("Filled — Save draft to keep");
        if (conflicts) {
          return {
            ok: true,
            notice: `Scene linked to ${
              priorProfile.name.trim() || "the saved character"
            }. The pasted character description differs from the saved one, so the shared character was left as it is — edit it in Character if you want the new version everywhere.`,
          };
        }
        return { ok: true };
      } catch {
        return failIngest(
          setIngestError,
          "Network error extracting scene fields"
        );
      } finally {
        setIngestBusy(false);
      }
    },
    [
      activePackage,
      applyExtractedToSelectedScene,
      atomState,
      edits.primaryCharacter,
      formatId,
      promptMode,
      selectedSceneId,
      setEditsByFormat,
      setIngestBusy,
      setIngestError,
      setSaveLabel,
    ]
  );

  return {
    ingestScenePrompt,
    startFromGeneratedScene,
    applyExtractedToSelectedScene,
  };
}
