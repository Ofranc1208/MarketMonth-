import type {
  AtomValidationReport,
  ContentAtom,
} from "@/brain/atom";
import type { ContentProductionBundle } from "@/brain/content-studio";

export type StudioPromptMode = "generated" | "manual";

export type SceneAssetType = "image" | "video";

export type PrimaryCharacterDraft = {
  id: string;
  name: string;
  identityPrompt: string;
  continuityPrompt: string;
  referenceImageUrl: string;
  referenceAssetRef: string;
  status: "draft" | "locked";
  updatedAt: string;
};

export type SceneEditFields = {
  visualPrompt: string;
  narration: string;
  /** TTS delivery notes — not spoken. */
  voiceDirection: string;
  onScreenText: string;
  /** Durable Veo action instructions — used when assetType is video. */
  motionPrompt: string;
  assetType: SceneAssetType;
  /** Link to Short-level primaryCharacter.id when set. */
  characterId: string;
};

export type AtomLoadState =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "ready";
      atom: ContentAtom;
      validation: AtomValidationReport | null;
      recordRevision: number;
      companyId: string;
      buildKey: string | null;
    }
  | { status: "error"; error: string; statusCode?: number };

export type BundleState =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "ready";
      bundle: ContentProductionBundle;
      warnings: string[];
      loadedExisting: boolean;
    }
  | { status: "error"; error: string };

/** Package-level durable-edit fields (Short Manual includes globalVisualStyle + character). */
export type FormatEdits = {
  imagePrompt: string;
  voiceoverPrompt: string;
  script: string;
  globalVisualStyle: string;
  primaryCharacter: PrimaryCharacterDraft;
};

export const EMPTY_CHARACTER: PrimaryCharacterDraft = {
  id: "",
  name: "",
  identityPrompt: "",
  continuityPrompt: "",
  referenceImageUrl: "",
  referenceAssetRef: "",
  status: "draft",
  updatedAt: "",
};

export const EMPTY_EDITS: FormatEdits = {
  imagePrompt: "",
  voiceoverPrompt: "",
  script: "",
  globalVisualStyle: "",
  primaryCharacter: { ...EMPTY_CHARACTER },
};

export const EMPTY_SCENE: SceneEditFields = {
  visualPrompt: "",
  narration: "",
  voiceDirection: "",
  onScreenText: "",
  motionPrompt: "",
  assetType: "image",
  characterId: "",
};
