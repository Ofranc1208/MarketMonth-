import { useCallback } from "react";

import { importSavedSceneStillRequest } from "../studio-production-api";
import type { StudioPromptMode } from "../types";

import type { StudioEditActionsDeps } from "./types";

type SceneStillImportDeps = Pick<
  StudioEditActionsDeps,
  | "atomState"
  | "formatId"
  | "selectedSceneId"
  | "setPromptModeState"
  | "setRenderBusy"
  | "setRenderMessage"
  | "setRenderError"
  | "applyReadyBundle"
> & {
  promptMode: StudioPromptMode;
  dirty: boolean;
};

export function useSceneStillImport({
  atomState,
  formatId,
  promptMode,
  selectedSceneId,
  dirty,
  setPromptModeState,
  setRenderBusy,
  setRenderMessage,
  setRenderError,
  applyReadyBundle,
}: SceneStillImportDeps) {
  const importSceneStill = useCallback(
    async (file: File): Promise<boolean> => {
      if (atomState.status !== "ready") return false;
      if (formatId !== "youtube_short" || promptMode !== "manual") return false;
      if (!selectedSceneId) return false;
      if (dirty) {
        setRenderError("Save this scene before uploading.");
        setRenderMessage(null);
        return false;
      }

      setRenderBusy("image", true);
      setRenderError(null);
      setRenderMessage(null);
      try {
        const result = await importSavedSceneStillRequest({
          atomId: atomState.atom.atom_id,
          sceneId: selectedSceneId,
          file,
        });
        if (!result.ok) {
          if (result.bundle) {
            applyReadyBundle(result.bundle);
            setPromptModeState("manual");
          }
          setRenderError(result.error);
          return false;
        }
        applyReadyBundle(result.bundle);
        setPromptModeState("manual");
        setRenderMessage(result.message);
        return true;
      } catch {
        setRenderError("Network error uploading scene media");
        return false;
      } finally {
        setRenderBusy("image", false);
      }
    },
    [
      applyReadyBundle,
      atomState,
      dirty,
      formatId,
      promptMode,
      selectedSceneId,
      setPromptModeState,
      setRenderBusy,
      setRenderError,
      setRenderMessage,
    ]
  );

  return { importSceneStill };
}
