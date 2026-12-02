import type {
  AtomValidationReport,
  ContentAtom,
} from "@/brain/atom";
import type {
  ContentProductionBundle,
  OstHeadlinePair,
  OstTitleColorPreset,
} from "@/brain/content-studio";
import { emptyOstHeadline } from "@/brain/content-studio";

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
  /** Seconds from scene start before title enter. Null = default. */
  ostAppearAfterSeconds: number | null;
  /** Seconds from scene start when title fade-out starts. Null = hold to end. */
  ostHideAtSeconds: number | null;
  /** Shorts title color preset. */
  ostTitleColor: OstTitleColorPreset;
  /** Custom title overlay hex. Null = use the preset. */
  ostTitleColorHex: string | null;
  /** Two independently timed headlines. Empty pair = use onScreenText blob. */
  ostHeadlines: OstHeadlinePair;
  /** Durable Veo action instructions — used when assetType is video. */
  motionPrompt: string;
  assetType: SceneAssetType;
  /** Link to Short-level primaryCharacter.id when set. */
  characterId: string;
  /** Scene narrator override. Empty follows the project narrator. */
  narratorVoice: string;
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
  /** Project narrator. Empty → Achird until the user picks one. */
  narratorVoice: string;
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
  narratorVoice: "",
};

export const EMPTY_SCENE: SceneEditFields = {
  visualPrompt: "",
  narration: "",
  voiceDirection: "",
  onScreenText: "",
  ostAppearAfterSeconds: null,
  ostHideAtSeconds: null,
  ostTitleColor: "sage",
  ostTitleColorHex: null,
  ostHeadlines: [emptyOstHeadline(), emptyOstHeadline()],
  motionPrompt: "",
  assetType: "image",
  characterId: "",
  narratorVoice: "",
};
