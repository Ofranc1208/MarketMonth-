import type {
  ContentFormatPackage,
} from "@/brain/content-studio";

import type {
  SceneAssetType,
  SceneEditFields,
} from "../../../hooks/use-atom-content-studio";
import type { RenderBusyMap } from "../../../hooks/use-atom-content-studio/render-busy";
import type { FullGenerateProgress } from "../../../hooks/use-atom-content-studio/use-studio-edit-actions";

export type SceneAssetPanelProps = {
  pkg: ContentFormatPackage;
  selectedSceneId: string;
  sceneEdits: SceneEditFields;
  fieldsReadOnly: boolean;
  dirty: boolean;
  /** @deprecated prefer renderBusyMap — true when any render op is busy */
  renderBusy?: boolean;
  renderBusyMap?: RenderBusyMap;
  renderMessage: string | null;
  renderError: string | null;
  saveLabel: string;
  onSave: () => void | Promise<void>;
  onReset: () => void | Promise<void>;
  onSceneAssetTypeChange: (v: SceneAssetType) => void;
  onSceneMotionPromptChange: (v: string) => void;
  onValidateImageRender?: () => void | Promise<boolean>;
  onImportSceneStill?: (file: File) => void | Promise<boolean>;
  projectNarrator?: string;
  onProjectNarratorChange?: (voiceId: string) => void;
  onSceneNarratorChange?: (voiceId: string) => void;
  onGenerateSceneVoice?: () => void | Promise<boolean>;
  onClearSceneVoice?: () => void | Promise<boolean>;
  onGenerateSceneVideo?: (
    provider?: "veo" | "runpod-comfy"
  ) => void | Promise<boolean>;
  onClearSceneVideo?: () => void | Promise<boolean>;
  onStopGpu?: () => void | Promise<boolean>;
  onAcceptSceneMotion?: (accepted: boolean) => void | Promise<boolean>;
  onComposeSceneMp4?: () => void | Promise<boolean>;
  onGenerateCompleteScene?: () => void | Promise<boolean>;
  fullGenerateProgress?: FullGenerateProgress | null;
};
