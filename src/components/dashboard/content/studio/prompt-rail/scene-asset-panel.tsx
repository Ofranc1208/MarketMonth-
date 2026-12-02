"use client";

import { useEffect, useRef } from "react";

import { computeSceneReadiness } from "@/brain/content-studio";

import {
  studioAgentLog,
  studioFieldLens,
} from "../../hooks/use-atom-content-studio/seed-short-editors";
import { PromptRailActions } from "./prompt-rail-actions";
import { computeAssetActionState } from "./scene-asset-panel/asset-action-state";
import { ComposeCard } from "./scene-asset-panel/compose-card";
import { ReadinessChecklist } from "./scene-asset-panel/readiness-checklist";
import { StillTypeSection } from "./scene-asset-panel/still-type-section";
import type { SceneAssetPanelProps } from "./scene-asset-panel/types";
import { VoiceCard } from "./scene-asset-panel/voice-card";

export type { SceneAssetPanelProps } from "./scene-asset-panel/types";

/**
 * Thin orchestra: derive action/readiness state, compose section components.
 * Implementation pieces live in `./scene-asset-panel/`.
 */
export function SceneAssetPanel({
  pkg,
  selectedSceneId,
  sceneEdits,
  fieldsReadOnly,
  dirty,
  renderBusy = false,
  renderBusyMap = {},
  renderMessage,
  renderError,
  saveLabel,
  onSave,
  onReset,
  onSceneAssetTypeChange,
  onSceneMotionPromptChange,
  onValidateImageRender,
  onImportSceneStill,
  projectNarrator,
  onProjectNarratorChange,
  onSceneNarratorChange,
  onGenerateSceneVoice,
  onClearSceneVoice,
  onGenerateSceneVideo,
  onClearSceneVideo,
  onStopGpu,
  onAcceptSceneMotion,
  onComposeSceneMp4,
  onGenerateCompleteScene,
  fullGenerateProgress = null,
}: SceneAssetPanelProps) {
  const state = computeAssetActionState({
    pkg,
    selectedSceneId,
    sceneEdits,
    dirty,
    renderBusy,
    renderBusyMap,
    fullGenerateProgress,
    onValidateImageRender,
    onGenerateSceneVoice,
    onGenerateSceneVideo,
    onComposeSceneMp4,
    onGenerateCompleteScene,
  });

  const selectedScene = pkg.scenes.find((s) => s.id === selectedSceneId);
  // Overlay draft assetType so Motion shows Not required as soon as Still image
  // is selected (package may still be "video" until Save / Complete Scene).
  const readiness =
    selectedScene && "visualPrompt" in selectedScene
      ? computeSceneReadiness({
          scene: {
            ...selectedScene,
            assetType: sceneEdits.assetType,
            visualPrompt: sceneEdits.visualPrompt,
            motionPrompt: sceneEdits.motionPrompt,
            // Draft narration drives the advisory 8s motion-clip budget hint.
            narration: sceneEdits.narration,
          },
          promptSaved: !dirty,
        })
      : null;

  // #region agent log
  const readinessLogKeyRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!selectedScene || !readiness) return;
    const draftLens = studioFieldLens(sceneEdits);
    const pkgLens = studioFieldLens(selectedScene);
    const readinessKey = JSON.stringify({
      selectedSceneId,
      dirty,
      promptReady: readiness.promptSaved,
      draftLens,
      pkgLens,
      completeDisabled: state.completeDisabled,
    });
    if (readinessLogKeyRef.current === readinessKey) return;
    readinessLogKeyRef.current = readinessKey;
    studioAgentLog(
      "E",
      "scene-asset-panel.tsx:readiness",
      "studio.readiness.compute",
      {
        sceneId: selectedSceneId,
        dirty: Boolean(dirty),
        promptSavedFlag: !dirty,
        promptReady: readiness.promptSaved,
        completeDisabled: state.completeDisabled,
        completeDisabledReason: state.completeDisabledReason,
        assetType: sceneEdits.assetType,
        draft: draftLens,
        package: pkgLens,
        draftVsPackageMismatch:
          draftLens.visualLength !== pkgLens.visualLength ||
          draftLens.narrationLength !== pkgLens.narrationLength,
        sceneCount: pkg.scenes.length,
      }
    );
  }, [
    selectedScene,
    readiness,
    sceneEdits,
    selectedSceneId,
    dirty,
    state.completeDisabled,
    state.completeDisabledReason,
    pkg.scenes.length,
  ]);
  // #endregion

  return (
    <section
      className="studio-asset-panel"
      data-testid="studio-validate-image-render"
      aria-label="Scene asset workflow"
    >
      {readiness ? <ReadinessChecklist readiness={readiness} /> : null}

      <StillTypeSection
        sceneEdits={sceneEdits}
        fieldsReadOnly={fieldsReadOnly}
        dirty={dirty}
        renderError={renderError}
        renderMessage={renderMessage}
        state={state}
        onSceneAssetTypeChange={onSceneAssetTypeChange}
        onSceneMotionPromptChange={onSceneMotionPromptChange}
        onValidateImageRender={onValidateImageRender}
        onImportSceneStill={onImportSceneStill}
        onGenerateSceneVideo={onGenerateSceneVideo}
        onClearSceneVideo={onClearSceneVideo}
        onStopGpu={onStopGpu}
        onAcceptSceneMotion={onAcceptSceneMotion}
      />

      <VoiceCard
        state={state}
        fieldsReadOnly={fieldsReadOnly}
        projectNarrator={projectNarrator}
        sceneNarrator={sceneEdits.narratorVoice}
        onProjectNarratorChange={onProjectNarratorChange}
        onSceneNarratorChange={onSceneNarratorChange}
        onGenerateSceneVoice={onGenerateSceneVoice}
        onClearSceneVoice={onClearSceneVoice}
      />

      <ComposeCard
        state={state}
        fullGenerateProgress={fullGenerateProgress}
        onComposeSceneMp4={onComposeSceneMp4}
        onGenerateCompleteScene={onGenerateCompleteScene}
      />

      <div className="studio-asset-panel__footer">
        <PromptRailActions
          dirty={dirty}
          fieldsReadOnly={fieldsReadOnly}
          isManualWorkspace
          embedded
          saveLabel={saveLabel}
          onSave={onSave}
          onReset={onReset}
        />
      </div>
    </section>
  );
}
