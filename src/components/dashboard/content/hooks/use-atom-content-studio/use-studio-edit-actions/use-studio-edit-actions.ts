import { useCallback, useMemo } from "react";

import { useDerivedEditState } from "./use-derived-edit-state";
import { useSaveResetActions } from "./use-save-reset-actions";
import { useSceneImageRender } from "./use-scene-image-render";
import { useSceneStillImport } from "./use-scene-still-import";
import { useSceneIngestActions } from "./use-scene-ingest-actions";
import { useSceneStructureActions } from "./use-scene-structure-actions";
import { useAssembleFinalShort } from "./use-assemble-final-short";
import { useSceneComposedVideoRender } from "./use-scene-composed-video-render";
import { useSceneFullGenerate } from "./use-scene-full-generate";
import { useGenerateAllScenes } from "./use-generate-all-scenes";
import { useSceneMotionAccept } from "./use-scene-motion-accept";
import { useSceneVideoRender } from "./use-scene-video-render";
import { useSceneVoiceRender } from "./use-scene-voice-render";
import type { StudioEditActionsDeps } from "./types";

/**
 * Format selection, derived edits, save/reset/scene structure.
 * Called only from useAtomContentStudio (owns no React state).
 */
export function useStudioEditActions({
  atomState,
  packages,
  formatId,
  setFormatIdState,
  selectedSceneId,
  setSelectedSceneId,
  editsByFormat,
  setEditsByFormat,
  sceneEditsById,
  setSceneEditsById,
  promptMode,
  setPromptModeState,
  setSaveLabel,
  setIngestBusy,
  setIngestError,
  setRenderBusy,
  clearRenderBusy,
  renderBusyMap,
  setRenderMessage,
  setRenderError,
  applyReadyBundle,
}: StudioEditActionsDeps) {
  const {
    activePackage,
    setFormatId,
    edits,
    selectedSceneEdits,
    dirty,
    setPromptMode,
    setEditField,
    setPrimaryCharacter,
    setSceneEditField,
  } = useDerivedEditState({
    packages,
    formatId,
    setFormatIdState,
    selectedSceneId,
    setSelectedSceneId,
    editsByFormat,
    setEditsByFormat,
    sceneEditsById,
    setSceneEditsById,
    promptMode,
    setPromptModeState,
    setSaveLabel,
  });

  const { saveEdits, saveCharacter, resetEdits } = useSaveResetActions({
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
  });

  const {
    ingestScenePrompt,
    startFromGeneratedScene,
  } = useSceneIngestActions({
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
  });

  const { validateImageRender } = useSceneImageRender({
    atomState,
    formatId,
    promptMode,
    selectedSceneId,
    dirty,
    selectedSceneEdits,
    setPromptModeState,
    setRenderBusy,
    setRenderMessage,
    setRenderError,
    applyReadyBundle,
  });

  const { importSceneStill } = useSceneStillImport({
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
  });

  const { generateSceneVoice, clearSceneVoice } = useSceneVoiceRender({
    atomState,
    formatId,
    promptMode,
    selectedSceneId,
    dirty,
    selectedSceneEdits,
    setPromptModeState,
    setRenderBusy,
    setRenderMessage,
    setRenderError,
    applyReadyBundle,
  });

  const hasDurableStill = useMemo(() => {
    const scene = activePackage?.scenes.find((s) => s.id === selectedSceneId);
    return Boolean(
      scene && "render" in scene && scene.render?.assetUrl
    );
  }, [activePackage, selectedSceneId]);

  const hasDurableVoice = useMemo(() => {
    const scene = activePackage?.scenes.find((s) => s.id === selectedSceneId);
    return Boolean(
      scene &&
        "voice" in scene &&
        scene.voice?.assetUrl &&
        scene.voice.durationSeconds != null &&
        scene.voice.durationSeconds > 0
    );
  }, [activePackage, selectedSceneId]);

  const durableVideo = (() => {
    const scene = activePackage?.scenes.find((s) => s.id === selectedSceneId);
    return scene && "video" in scene ? scene.video : undefined;
  })();

  const { generateSceneVideo, clearSceneVideo, stopGpu } = useSceneVideoRender({
    atomState,
    formatId,
    promptMode,
    selectedSceneId,
    dirty,
    selectedSceneEdits,
    hasDurableStill,
    durableVideo,
    setPromptModeState,
    setRenderBusy,
    setRenderMessage,
    setRenderError,
    applyReadyBundle,
  });

  const { composeSceneMp4 } = useSceneComposedVideoRender({
    atomState,
    formatId,
    promptMode,
    selectedSceneId,
    dirty,
    selectedSceneEdits,
    hasDurableStill,
    hasDurableVoice,
    setPromptModeState,
    setRenderBusy,
    setRenderMessage,
    setRenderError,
    applyReadyBundle,
  });

  const {
    generateCompleteScene,
    fullGenerateProgress,
    clearFullGenerateProgress,
  } = useSceneFullGenerate({
    atomState,
    formatId,
    promptMode,
    selectedSceneId,
    dirty,
    selectedSceneEdits,
    activePackage,
    edits,
    sceneEditsById,
    setPromptModeState,
    setRenderBusy,
    renderBusyMap,
    setRenderMessage,
    setRenderError,
    setSaveLabel,
    applyReadyBundle,
  });

  const { setSceneMotionAccepted } = useSceneMotionAccept({
    atomState,
    formatId,
    promptMode,
    selectedSceneId,
    setPromptModeState,
    setRenderBusy,
    setRenderMessage,
    setRenderError,
    applyReadyBundle,
  });

  const {
    generateAllScenes,
    generateAllProgress,
    clearGenerateAllProgress,
  } = useGenerateAllScenes({
    atomState,
    formatId,
    promptMode,
    dirty,
    activePackage,
    setPromptModeState,
    setRenderBusy,
    renderBusyMap,
    setRenderMessage,
    setRenderError,
    applyReadyBundle,
  });

  const { assembleFinalShort } = useAssembleFinalShort({
    atomState,
    formatId,
    promptMode,
    setPromptModeState,
    setRenderBusy,
    setRenderMessage,
    setRenderError,
    applyReadyBundle,
  });

  const clearGenerateProgress = useCallback(() => {
    clearFullGenerateProgress();
    clearGenerateAllProgress();
  }, [clearFullGenerateProgress, clearGenerateAllProgress]);

  const {
    resetSelectedScene,
    applySceneCount,
    addScene,
    removeSelectedScene,
    clearSelectedScene,
    resetStudioCleanSlate,
  } = useSceneStructureActions({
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
    clearFullGenerateProgress: clearGenerateProgress,
    formatId,
  });

  return {
    activePackage,
    setFormatId,
    edits,
    selectedSceneEdits,
    dirty,
    setPromptMode,
    setEditField,
    setPrimaryCharacter,
    setSceneEditField,
    saveEdits,
    saveCharacter,
    resetEdits,
    resetSelectedScene,
    applySceneCount,
    addScene,
    removeSelectedScene,
    clearSelectedScene,
    resetStudioCleanSlate,
    ingestScenePrompt,
    startFromGeneratedScene,
    validateImageRender,
    importSceneStill,
    generateSceneVoice,
    clearSceneVoice,
    generateSceneVideo,
    clearSceneVideo,
    stopGpu,
    composeSceneMp4,
    generateCompleteScene,
    fullGenerateProgress,
    generateAllScenes,
    generateAllProgress,
    setSceneMotionAccepted,
    assembleFinalShort,
  };
}
