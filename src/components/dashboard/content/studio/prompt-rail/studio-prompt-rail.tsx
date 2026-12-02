"use client";

import { useState } from "react";
import { Copy, FileText, ImageIcon, Mic } from "lucide-react";

import type {
  ContentFormatPackage,
  OstHeadlinePair,
  OstTitleColorPreset,
} from "@/brain/content-studio";
import { Button } from "@/components/ui/button";

import type {
  PrimaryCharacterDraft,
  SceneAssetType,
  SceneEditFields,
  StudioPromptMode,
} from "../../hooks/use-atom-content-studio";
import type {
  FullGenerateProgress,
  SceneIngestResult,
} from "../../hooks/use-atom-content-studio/use-studio-edit-actions";
import { CharacterProfileCard } from "./character-profile-card";
import { CharacterProfileSheet } from "./character-profile-sheet";
import { FormatPrefs } from "./format-prefs";
import { GlobalVisualStyleField } from "./global-visual-style";
import { PromptCard } from "./prompt-card";
import { PromptModeToggle } from "./prompt-mode-toggle";
import { PromptRailActions } from "./prompt-rail-actions";
import { ResearchNotice } from "./research-notice";
import { SceneEditor } from "./scene-editor";

export type StudioPromptRailProps = {
  pkg: ContentFormatPackage | null;
  promptMode?: StudioPromptMode;
  onPromptModeChange?: (mode: StudioPromptMode) => void;
  selectedSceneId?: string | null;
  sceneEdits?: SceneEditFields;
  onSceneVisualPromptChange?: (v: string) => void;
  onSceneNarrationChange?: (v: string) => void;
  onSceneVoiceDirectionChange?: (v: string) => void;
  onSceneOnScreenTextChange?: (v: string) => void;
  onSceneOstAppearAfterChange?: (v: number | null) => void;
  onSceneOstHideAtChange?: (v: number | null) => void;
  onSceneOstTitleColorChange?: (v: OstTitleColorPreset) => void;
  onSceneOstTitleColorHexChange?: (v: string | null) => void;
  onSceneOstHeadlinesChange?: (v: OstHeadlinePair) => void;
  onSceneAssetTypeChange?: (v: SceneAssetType) => void;
  onSceneMotionPromptChange?: (v: string) => void;
  onResetScene?: () => void | Promise<void>;
  globalVisualStyle?: string;
  onGlobalVisualStyleChange?: (v: string) => void;
  primaryCharacter?: PrimaryCharacterDraft;
  onPrimaryCharacterChange?: (v: PrimaryCharacterDraft) => void;
  /** Per-scene character presence — "" unlinks the scene. */
  onSceneCharacterLinkChange?: (characterId: string) => void;
  onSaveCharacter?: (draft: PrimaryCharacterDraft) => Promise<boolean>;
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
  ingestBusy?: boolean;
  ingestError?: string | null;
  renderBusy?: boolean;
  renderBusyMap?: import("../../hooks/use-atom-content-studio/render-busy").RenderBusyMap;
  renderMessage?: string | null;
  renderError?: string | null;
  imagePrompt: string;
  voiceoverPrompt: string;
  script: string;
  onImagePromptChange: (v: string) => void;
  onVoiceoverPromptChange: (v: string) => void;
  onScriptChange: (v: string) => void;
  dirty: boolean;
  saveLabel: string;
  onSave: () => void | Promise<void>;
  onReset: () => void | Promise<void>;
  onCopyExternalPrompt?: () => void;
  promptCopied?: boolean;
};

export function StudioPromptRail({
  pkg,
  promptMode,
  onPromptModeChange,
  selectedSceneId,
  sceneEdits,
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
  globalVisualStyle,
  onGlobalVisualStyleChange,
  primaryCharacter,
  onPrimaryCharacterChange,
  onSceneCharacterLinkChange,
  onSaveCharacter,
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
  fullGenerateProgress,
  ingestBusy,
  ingestError,
  renderBusy,
  renderBusyMap,
  renderMessage,
  renderError,
  imagePrompt,
  voiceoverPrompt,
  script,
  onImagePromptChange,
  onVoiceoverPromptChange,
  onScriptChange,
  dirty,
  saveLabel,
  onSave,
  onReset,
  onCopyExternalPrompt,
  promptCopied,
}: StudioPromptRailProps) {
  const [characterOpen, setCharacterOpen] = useState(false);

  if (!pkg) {
    return (
      <aside
        className="studio-prompt-rail text-xs text-text-secondary"
        data-testid="studio-prompt-rail-empty"
      >
        Generating format package…
      </aside>
    );
  }

  const isShort = pkg.formatId === "youtube_short";
  const mode = promptMode ?? "manual";
  const fieldsReadOnly = isShort && mode === "generated";
  const showModeToggle = isShort && Boolean(onPromptModeChange);
  const isManualWorkspace = isShort && mode === "manual";
  const selectedScene =
    isShort && selectedSceneId
      ? pkg.scenes.find((s) => s.id === selectedSceneId)
      : null;
  const showSceneEditor =
    isShort &&
    Boolean(selectedScene) &&
    Boolean(sceneEdits) &&
    Boolean(onSceneVisualPromptChange) &&
    Boolean(selectedSceneId);

  return (
    <aside
      className="studio-prompt-rail"
      data-testid="studio-prompt-rail"
      data-prompt-mode={isShort ? mode : "n/a"}
    >
      {showModeToggle && onPromptModeChange ? (
        <PromptModeToggle
          mode={mode}
          onPromptModeChange={onPromptModeChange}
        />
      ) : null}

      {isManualWorkspace &&
      onGlobalVisualStyleChange &&
      globalVisualStyle !== undefined ? (
        <GlobalVisualStyleField
          value={globalVisualStyle}
          onChange={onGlobalVisualStyleChange}
          readOnly={fieldsReadOnly}
        />
      ) : null}

      {isManualWorkspace &&
      primaryCharacter &&
      onPrimaryCharacterChange &&
      onSaveCharacter ? (
        <>
          <CharacterProfileCard
            character={primaryCharacter}
            onOpen={() => setCharacterOpen(true)}
            readOnly={fieldsReadOnly}
          />
          <CharacterProfileSheet
            open={characterOpen}
            onOpenChange={setCharacterOpen}
            value={primaryCharacter}
            onChange={onPrimaryCharacterChange}
            onSave={onSaveCharacter}
            approvedSceneImageUrl={
              selectedScene?.render?.status === "succeeded"
                ? selectedScene.render.assetUrl
                : null
            }
            approvedSceneAssetRef={
              selectedScene?.render?.status === "succeeded"
                ? selectedScene.render.assetRef
                : null
            }
            readOnly={fieldsReadOnly}
          />
        </>
      ) : null}

      {/* Package-level clutter: Generated mode (and non-Short) only */}
      {!isManualWorkspace && pkg.status === "research_required" ? (
        <ResearchNotice unresolvedResearch={pkg.unresolvedResearch} />
      ) : null}

      {!isManualWorkspace && onCopyExternalPrompt ? (
        <Button
          type="button"
          variant="outline"
          className="studio-prompt-rail__copy h-8 justify-start rounded-xl px-2.5 text-xs"
          onClick={onCopyExternalPrompt}
          data-testid="studio-rail-copy-chatgpt"
        >
          <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          {promptCopied
            ? "Prompt copied — paste into ChatGPT"
            : "Use in ChatGPT (copy prompt)"}
        </Button>
      ) : null}

      {fieldsReadOnly ? (
        <p
          className="shrink-0 text-[10px] text-text-muted"
          data-testid="studio-prompt-mode-hint"
        >
          Generated baseline — switch to Manual to edit durable prompts.
        </p>
      ) : null}

      {!isManualWorkspace ? (
        <>
          <PromptCard
            title="Visual metaphor"
            icon={<ImageIcon className="h-3 w-3" aria-hidden />}
            value={imagePrompt}
            onChange={onImagePromptChange}
            maxHint={800}
            copyTestId="studio-copy-visual-metaphor"
            readOnly={fieldsReadOnly}
          />
          <PromptCard
            title="VO / voiceover"
            icon={<Mic className="h-3 w-3" aria-hidden />}
            value={voiceoverPrompt}
            onChange={onVoiceoverPromptChange}
            maxHint={2000}
            copyTestId="studio-copy-voiceover"
            readOnly={fieldsReadOnly}
          />
          <PromptCard
            title="Content / script"
            icon={<FileText className="h-3 w-3" aria-hidden />}
            value={script}
            onChange={onScriptChange}
            maxHint={4000}
            grow="script"
            copyTestId="studio-copy-script"
            readOnly={fieldsReadOnly}
          />
        </>
      ) : null}

      {showSceneEditor &&
      sceneEdits &&
      selectedSceneId &&
      onSceneVisualPromptChange &&
      onSceneNarrationChange &&
      onSceneVoiceDirectionChange &&
      onSceneOnScreenTextChange &&
      onSceneOstAppearAfterChange &&
      onSceneOstHideAtChange &&
      onSceneOstTitleColorChange &&
      onSceneOstTitleColorHexChange &&
      onSceneOstHeadlinesChange &&
      onSceneAssetTypeChange &&
      onSceneMotionPromptChange ? (
        <SceneEditor
          pkg={pkg}
          selectedSceneId={selectedSceneId}
          sceneEdits={sceneEdits}
          fieldsReadOnly={fieldsReadOnly}
          manualWorkspace={isManualWorkspace}
          dirty={dirty}
          ingestBusy={ingestBusy}
          ingestError={ingestError}
          renderBusy={renderBusy}
          renderBusyMap={renderBusyMap}
          renderMessage={renderMessage}
          renderError={renderError}
          saveLabel={saveLabel}
          onSave={isManualWorkspace ? onSave : undefined}
          onResetFormat={isManualWorkspace ? onReset : undefined}
          onPastePromptFill={
            isManualWorkspace ? onPastePromptFill : undefined
          }
          onStartFromGenerated={
            isManualWorkspace ? onStartFromGenerated : undefined
          }
          onValidateImageRender={
            isManualWorkspace ? onValidateImageRender : undefined
          }
          onImportSceneStill={
            isManualWorkspace ? onImportSceneStill : undefined
          }
          projectNarrator={isManualWorkspace ? projectNarrator : undefined}
          onProjectNarratorChange={
            isManualWorkspace ? onProjectNarratorChange : undefined
          }
          onSceneNarratorChange={
            isManualWorkspace ? onSceneNarratorChange : undefined
          }
          onGenerateSceneVoice={
            isManualWorkspace ? onGenerateSceneVoice : undefined
          }
          onClearSceneVoice={
            isManualWorkspace ? onClearSceneVoice : undefined
          }
          onGenerateSceneVideo={
            isManualWorkspace ? onGenerateSceneVideo : undefined
          }
          onClearSceneVideo={
            isManualWorkspace ? onClearSceneVideo : undefined
          }
          onStopGpu={isManualWorkspace ? onStopGpu : undefined}
          onAcceptSceneMotion={
            isManualWorkspace ? onAcceptSceneMotion : undefined
          }
          onComposeSceneMp4={
            isManualWorkspace ? onComposeSceneMp4 : undefined
          }
          onGenerateCompleteScene={
            isManualWorkspace ? onGenerateCompleteScene : undefined
          }
          fullGenerateProgress={
            isManualWorkspace ? fullGenerateProgress : undefined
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
          onSceneAssetTypeChange={onSceneAssetTypeChange}
          onSceneMotionPromptChange={onSceneMotionPromptChange}
          onResetScene={onResetScene}
          primaryCharacter={primaryCharacter}
          onSceneCharacterLinkChange={onSceneCharacterLinkChange}
        />
      ) : null}

      {!isManualWorkspace ? (
        <FormatPrefs
          aspectRatio={pkg.aspectRatio}
          durationSeconds={pkg.durationSeconds}
        />
      ) : null}

      {/* Manual Short embeds Save/Reset inside SceneAssetPanel footer. */}
      {!isManualWorkspace || !showSceneEditor ? (
        <PromptRailActions
          dirty={dirty}
          fieldsReadOnly={fieldsReadOnly}
          isManualWorkspace={isManualWorkspace}
          saveLabel={saveLabel}
          onSave={onSave}
          onReset={onReset}
        />
      ) : null}
    </aside>
  );
}
