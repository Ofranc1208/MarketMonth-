"use client";

import { useState } from "react";
import { ClipboardPaste } from "lucide-react";

import {
  hasOperatorImportedStill,
  type ContentFormatPackage,
  headlinesFromScene,
  type OstHeadlinePair,
  type OstTitleColorPreset,
  type SceneCard,
} from "@/brain/content-studio";
import { Button } from "@/components/ui/button";

import type {
  PrimaryCharacterDraft,
  SceneAssetType,
  SceneEditFields,
} from "../../hooks/use-atom-content-studio";
import type {
  FullGenerateProgress,
  SceneIngestResult,
} from "../../hooks/use-atom-content-studio/use-studio-edit-actions";
import { PastePromptSheet } from "./paste-prompt-sheet";

import { PromptFieldAccordion } from "./prompt-field-accordion";
import { SceneAssetPanel } from "./scene-asset-panel";
import { SceneCharacterLink } from "./scene-character-link";

type SceneEditorProps = {
  pkg: ContentFormatPackage;
  selectedSceneId: string;
  sceneEdits: SceneEditFields;
  fieldsReadOnly: boolean;
  /** Compact Manual workspace (hides nested “Scene · id” chrome). */
  manualWorkspace?: boolean;
  dirty?: boolean;
  ingestBusy?: boolean;
  ingestError?: string | null;
  renderBusy?: boolean;
  renderBusyMap?: import("../../hooks/use-atom-content-studio/render-busy").RenderBusyMap;
  renderMessage?: string | null;
  renderError?: string | null;
  saveLabel?: string;
  onSave?: () => void | Promise<void>;
  onResetFormat?: () => void | Promise<void>;
  onPastePromptFill?: (prompt: string) => Promise<SceneIngestResult>;
  onStartFromGenerated?: () => void;
  onValidateImageRender?: () => void | Promise<boolean>;
  onImportSceneStill?: (file: File) => void | Promise<boolean>;
  projectNarrator?: string;
  onProjectNarratorChange?: (voiceId: string) => void;
  onSceneNarratorChange?: (voiceId: string) => void;
  onGenerateSceneVoice?: () => void | Promise<boolean>;
  onClearSceneVoice?: () => void | Promise<boolean>;
  onGenerateSceneVideo?: () => void | Promise<boolean>;
  onClearSceneVideo?: () => void | Promise<boolean>;
  onStopGpu?: () => void | Promise<boolean>;
  onAcceptSceneMotion?: (accepted: boolean) => void | Promise<boolean>;
  onComposeSceneMp4?: () => void | Promise<boolean>;
  onGenerateCompleteScene?: () => void | Promise<boolean>;
  fullGenerateProgress?: FullGenerateProgress | null;
  onSceneVisualPromptChange: (v: string) => void;
  onSceneNarrationChange: (v: string) => void;
  onSceneVoiceDirectionChange: (v: string) => void;
  onSceneOnScreenTextChange: (v: string) => void;
  onSceneOstAppearAfterChange: (v: number | null) => void;
  onSceneOstHideAtChange: (v: number | null) => void;
  onSceneOstTitleColorChange: (v: OstTitleColorPreset) => void;
  onSceneOstTitleColorHexChange: (v: string | null) => void;
  onSceneOstHeadlinesChange: (v: OstHeadlinePair) => void;
  onSceneAssetTypeChange: (v: SceneAssetType) => void;
  onSceneMotionPromptChange: (v: string) => void;
  onResetScene?: () => void | Promise<void>;
  /** Short-level character profile, for the per-scene presence control. */
  primaryCharacter?: PrimaryCharacterDraft;
  onSceneCharacterLinkChange?: (characterId: string) => void;
};

export function SceneEditor({
  pkg,
  selectedSceneId,
  sceneEdits,
  fieldsReadOnly,
  manualWorkspace = false,
  dirty = false,
  ingestBusy = false,
  ingestError = null,
  renderBusy = false,
  renderBusyMap,
  renderMessage = null,
  renderError = null,
  saveLabel = "Save Scene",
  onSave,
  onResetFormat,
  onPastePromptFill,
  onStartFromGenerated,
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
  onSceneVisualPromptChange,
  onSceneNarrationChange,
  onSceneVoiceDirectionChange,
  onSceneOnScreenTextChange,
  onSceneOstAppearAfterChange,
  onSceneOstHideAtChange,
  onSceneOstTitleColorChange,
  onSceneOstTitleColorHexChange,
  onSceneOstHeadlinesChange,
  onSceneAssetTypeChange,
  onSceneMotionPromptChange,
  onResetScene,
  primaryCharacter,
  onSceneCharacterLinkChange,
}: SceneEditorProps) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const selectedScene = pkg.scenes.find((s) => s.id === selectedSceneId);
  const sceneIndex = selectedScene ? selectedScene.order + 1 : null;
  const sceneCount = pkg.scenes.length;
  const sceneLabel =
    sceneIndex != null
      ? `Scene ${sceneIndex} of ${sceneCount}`
      : "Selected scene";

  const showAssetWorkflow =
    manualWorkspace &&
    !fieldsReadOnly &&
    Boolean(onValidateImageRender) &&
    Boolean(onSave) &&
    Boolean(onResetFormat);

  return (
    <div
      className={
        manualWorkspace
          ? "space-y-2"
          : "studio-prompt-card studio-prompt-card--compact"
      }
      data-testid="studio-scene-editor"
      data-scene-id={selectedSceneId}
      data-manual-workspace={manualWorkspace ? "true" : "false"}
    >
      <div className="flex items-center justify-between gap-2">
        <p
          className="studio-prompt-card__title"
          data-testid="studio-scene-label"
        >
          {manualWorkspace
            ? sceneLabel
            : `Scene ${sceneIndex ?? "—"} · ${selectedSceneId}`}
        </p>
        {!manualWorkspace && onResetScene ? (
          <button
            type="button"
            className="text-[10px] text-text-muted underline-offset-2 hover:underline"
            onClick={() => {
              void onResetScene();
            }}
            data-testid="studio-reset-scene"
          >
            Reset scene
          </button>
        ) : null}
      </div>

      {manualWorkspace && onPastePromptFill && !fieldsReadOnly ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            className="h-8 rounded-xl px-2.5 text-xs"
            onClick={() => setPasteOpen(true)}
            data-testid="studio-paste-prompt"
          >
            <ClipboardPaste className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            Paste Prompt
          </Button>
          {onStartFromGenerated ? (
            <button
              type="button"
              className="text-[10px] text-text-muted underline-offset-2 hover:underline"
              onClick={onStartFromGenerated}
              data-testid="studio-start-from-generated"
            >
              Start from generated scene
            </button>
          ) : null}
          {onResetScene ? (
            <button
              type="button"
              className="text-[10px] text-text-muted underline-offset-2 hover:underline"
              onClick={() => {
                void onResetScene();
              }}
              data-testid="studio-reset-scene"
            >
              Reset Scene
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        className={
          manualWorkspace
            ? "space-y-1.5"
            : "mt-1.5 space-y-1.5 border-t border-border/50 pt-1.5"
        }
      >
        <PromptFieldAccordion
          sceneEdits={sceneEdits}
          fieldsReadOnly={fieldsReadOnly}
          importedStill={
            Boolean(
              selectedScene &&
                "visualPrompt" in selectedScene &&
                hasOperatorImportedStill(selectedScene as SceneCard)
            )
          }
          onSceneVisualPromptChange={onSceneVisualPromptChange}
          onSceneNarrationChange={onSceneNarrationChange}
          onSceneVoiceDirectionChange={onSceneVoiceDirectionChange}
          onSceneOnScreenTextChange={onSceneOnScreenTextChange}
          onSceneOstAppearAfterChange={onSceneOstAppearAfterChange}
          onSceneOstHideAtChange={onSceneOstHideAtChange}
          onSceneOstTitleColorChange={onSceneOstTitleColorChange}
          onSceneOstTitleColorHexChange={onSceneOstTitleColorHexChange}
          onSceneOstHeadlinesChange={onSceneOstHeadlinesChange}
          onSceneMotionPromptChange={onSceneMotionPromptChange}
          voiceDurationSeconds={
            selectedScene && "voice" in selectedScene
              ? selectedScene.voice?.durationSeconds ??
                selectedScene.durationSeconds
              : selectedScene?.durationSeconds
          }
          savedSnapshot={
            selectedScene
              ? {
                  visualPrompt: selectedScene.visualPrompt,
                  narration: selectedScene.narration,
                  voiceDirection: selectedScene.voiceDirection ?? "",
                  onScreenText: selectedScene.onScreenText ?? "",
                  ostAppearAfterSeconds:
                    selectedScene.ostAppearAfterSeconds ?? null,
                  ostHideAtSeconds: selectedScene.ostHideAtSeconds ?? null,
                  ostTitleColor: selectedScene.ostTitleColor ?? "sage",
                  ostTitleColorHex: selectedScene.ostTitleColorHex ?? null,
                  ostHeadlines: headlinesFromScene(selectedScene),
                  motionPrompt: selectedScene.motionPrompt ?? "",
                  assetType: selectedScene.assetType ?? "image",
                  characterId: selectedScene.characterId ?? "",
                  narratorVoice: selectedScene.narratorVoice ?? "",
                }
              : null
          }
        />

        {onSceneCharacterLinkChange ? (
          <SceneCharacterLink
            character={primaryCharacter}
            linkedId={sceneEdits.characterId}
            disabled={fieldsReadOnly}
            onChange={onSceneCharacterLinkChange}
          />
        ) : null}

        {showAssetWorkflow && onSave && onResetFormat ? (
          <SceneAssetPanel
            pkg={pkg}
            selectedSceneId={selectedSceneId}
            sceneEdits={sceneEdits}
            fieldsReadOnly={fieldsReadOnly}
            dirty={dirty}
            renderBusy={renderBusy}
            renderBusyMap={renderBusyMap}
            renderMessage={renderMessage}
            renderError={renderError}
            saveLabel={saveLabel}
            onSave={onSave}
            onReset={onResetFormat}
            onSceneAssetTypeChange={onSceneAssetTypeChange}
            onSceneMotionPromptChange={onSceneMotionPromptChange}
            onValidateImageRender={onValidateImageRender}
            onImportSceneStill={onImportSceneStill}
            projectNarrator={projectNarrator}
            onProjectNarratorChange={onProjectNarratorChange}
            onSceneNarratorChange={onSceneNarratorChange}
            onGenerateSceneVoice={onGenerateSceneVoice}
            onClearSceneVoice={onClearSceneVoice}
            onGenerateSceneVideo={onGenerateSceneVideo}
            onClearSceneVideo={onClearSceneVideo}
            onStopGpu={onStopGpu}
            onAcceptSceneMotion={onAcceptSceneMotion}
            onComposeSceneMp4={onComposeSceneMp4}
            onGenerateCompleteScene={onGenerateCompleteScene}
            fullGenerateProgress={fullGenerateProgress}
          />
        ) : !manualWorkspace ? (
          <div
            className="flex items-center justify-between gap-2 text-xs"
            data-testid="studio-scene-asset-type"
          >
            <span className="text-text-muted">Scene Visual</span>
            <div
              className="studio-prompt-mode"
              role="group"
              aria-label="Scene visual"
            >
              <button
                type="button"
                className="studio-prompt-mode__btn"
                data-active={
                  sceneEdits.assetType === "image" ? "true" : "false"
                }
                aria-pressed={sceneEdits.assetType === "image"}
                disabled={fieldsReadOnly}
                onClick={() => onSceneAssetTypeChange("image")}
                data-testid="studio-scene-asset-image"
              >
                Still image
              </button>
              <button
                type="button"
                className="studio-prompt-mode__btn"
                data-active={
                  sceneEdits.assetType === "video" ? "true" : "false"
                }
                aria-pressed={sceneEdits.assetType === "video"}
                disabled={fieldsReadOnly}
                onClick={() => onSceneAssetTypeChange("video")}
                data-testid="studio-scene-asset-video"
              >
                Motion video
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {onPastePromptFill ? (
        <PastePromptSheet
          open={pasteOpen}
          onOpenChange={(next) => {
            setPasteOpen(next);
            if (!next) setPasteNotice(null);
          }}
          sceneLabel={sceneLabel}
          busy={ingestBusy}
          error={ingestError}
          notice={pasteNotice}
          onFillScene={async (prompt) => {
            setPasteNotice(null);
            const result = await onPastePromptFill(prompt);
            // Notices stay on screen — the fields are filled either way, so the
            // user closes the sheet once they have read it.
            if (result.ok && result.notice) {
              setPasteNotice(result.notice);
              return;
            }
            if (result.ok) setPasteOpen(false);
            // Failures: hook returns concrete error and sets ingestError —
            // do not invent a fallback from stale React error state.
          }}
        />
      ) : null}
    </div>
  );
}
