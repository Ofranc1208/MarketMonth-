import { useCallback } from "react";

import type { ContentFormatId } from "@/brain/content-studio";

import {
  addSceneAction,
  applySceneCountAction,
  clearSelectedSceneAction,
  removeSelectedSceneAction,
  resetSelectedSceneAction,
  resetStudioCleanSlateAction,
} from "../studio-scene-actions";

import type { StudioEditActionsDeps } from "./types";

type SceneStructureDeps = Pick<
  StudioEditActionsDeps,
  | "atomState"
  | "selectedSceneId"
  | "applyReadyBundle"
  | "setSaveLabel"
  | "setPromptModeState"
  | "setIngestBusy"
  | "setIngestError"
  | "clearRenderBusy"
  | "setRenderMessage"
  | "setRenderError"
> & {
  formatId: ContentFormatId;
  clearFullGenerateProgress: () => void;
};

export function useSceneStructureActions({
  atomState,
  selectedSceneId,
  applyReadyBundle,
  setSaveLabel,
  setPromptModeState,
  setIngestBusy,
  setIngestError,
  clearRenderBusy,
  setRenderMessage,
  setRenderError,
  clearFullGenerateProgress,
  formatId,
}: SceneStructureDeps) {
  const resetSelectedScene = useCallback(
    () =>
      resetSelectedSceneAction(
        {
          atomState,
          selectedSceneId,
          applyReadyBundle,
          setSaveLabel,
          setPromptModeState,
        },
        formatId
      ),
    [
      applyReadyBundle,
      atomState,
      formatId,
      selectedSceneId,
      setPromptModeState,
      setSaveLabel,
    ]
  );

  const applySceneCount = useCallback(
    (count: number) =>
      applySceneCountAction(
        {
          atomState,
          selectedSceneId,
          applyReadyBundle,
          setSaveLabel,
          setPromptModeState,
        },
        count
      ),
    [
      applyReadyBundle,
      atomState,
      selectedSceneId,
      setPromptModeState,
      setSaveLabel,
    ]
  );

  const addScene = useCallback(
    () =>
      addSceneAction({
        atomState,
        selectedSceneId,
        applyReadyBundle,
        setSaveLabel,
        setPromptModeState,
      }),
    [
      applyReadyBundle,
      atomState,
      selectedSceneId,
      setPromptModeState,
      setSaveLabel,
    ]
  );

  const removeSelectedScene = useCallback(
    () =>
      removeSelectedSceneAction({
        atomState,
        selectedSceneId,
        applyReadyBundle,
        setSaveLabel,
        setPromptModeState,
      }),
    [
      applyReadyBundle,
      atomState,
      selectedSceneId,
      setPromptModeState,
      setSaveLabel,
    ]
  );

  const clearSelectedScene = useCallback(
    () =>
      clearSelectedSceneAction({
        atomState,
        selectedSceneId,
        applyReadyBundle,
        setSaveLabel,
        setPromptModeState,
      }),
    [
      applyReadyBundle,
      atomState,
      selectedSceneId,
      setPromptModeState,
      setSaveLabel,
    ]
  );

  const clearStudioEphemeral = useCallback(() => {
    clearRenderBusy();
    setRenderError(null);
    setRenderMessage(null);
    setIngestBusy(false);
    setIngestError(null);
    clearFullGenerateProgress();
  }, [
    clearFullGenerateProgress,
    clearRenderBusy,
    setIngestBusy,
    setIngestError,
    setRenderError,
    setRenderMessage,
  ]);

  const resetStudioCleanSlate = useCallback(
    () =>
      resetStudioCleanSlateAction({
        atomState,
        selectedSceneId,
        applyReadyBundle,
        setSaveLabel,
        setPromptModeState,
        clearStudioEphemeral,
      }),
    [
      applyReadyBundle,
      atomState,
      clearStudioEphemeral,
      selectedSceneId,
      setPromptModeState,
      setSaveLabel,
    ]
  );

  return {
    resetSelectedScene,
    applySceneCount,
    addScene,
    removeSelectedScene,
    clearSelectedScene,
    resetStudioCleanSlate,
  };
}
