import type { AtomValidationReport, ContentAtom } from "@/brain/atom";
import type {
  ContentFormatId,
  ContentFormatPackage,
  ContentProductionBundle,
  OstHeadlinePair,
  OstTitleColorPreset,
  PlatformId,
} from "@/brain/content-studio";

import type {
  PrimaryCharacterDraft,
  SceneAssetType,
  SceneEditFields,
  StudioPromptMode,
} from "../../hooks/use-atom-content-studio";
import type {
  FullGenerateProgress,
  GenerateAllProgress,
  SceneIngestResult,
} from "../../hooks/use-atom-content-studio/use-studio-edit-actions";

export type VisionShellProps = {
  atom: ContentAtom;
  validation: AtomValidationReport | null;
  recordRevision: number;
  bundle: ContentProductionBundle | null;
  bundleLoading: boolean;
  bundleError: string | null;
  warnings: string[];
  platform: PlatformId;
  onPlatformChange: (id: PlatformId) => void;
  formatId: ContentFormatId;
  onFormatChange: (id: ContentFormatId) => void;
  packages: ContentFormatPackage[];
  activePackage: ContentFormatPackage | null;
  selectedSceneId: string | null;
  onSelectScene: (id: string) => void;
  promptMode: StudioPromptMode;
  onPromptModeChange: (mode: StudioPromptMode) => void;
  sceneEdits: SceneEditFields;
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
  onResetScene: () => void | Promise<void>;
  onRemoveScene?: () => void | Promise<void>;
  onClearScene?: () => void | Promise<void>;
  onAddScene?: () => void | Promise<void>;
  onResetStudioCleanSlate?: () => void | Promise<void>;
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
  onRegenerate: () => void;
  productionLocked: boolean;
  onAssembleFinalShort?: () => void | Promise<boolean>;
  assembleBusy?: boolean;
  onGenerateAllScenes?: () => void | Promise<boolean>;
  generateAllBusy?: boolean;
  generateAllProgress?: GenerateAllProgress | null;
};
