import { z } from "zod";

import {
  YOUTUBE_SHORT_DURATION_DEFAULT_SECONDS,
  YOUTUBE_SHORT_DURATION_MAX_SECONDS,
  YOUTUBE_SHORT_SCENE_DURATION_MAX_SECONDS,
} from "./duration-policy";
import {
  PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS,
  PRIMARY_CHARACTER_IDENTITY_MAX_CHARS,
  PRIMARY_CHARACTER_NAME_MAX_CHARS,
  SCENE_NARRATION_MAX_CHARS,
  SCENE_ON_SCREEN_TEXT_MAX_CHARS,
  SCENE_VISUAL_PROMPT_MAX_CHARS,
  SCENE_VOICE_DIRECTION_MAX_CHARS,
  SHORT_PACKAGE_IMAGE_PROMPT_MAX_CHARS,
} from "./scene-field-limits";

export {
  PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS,
  PRIMARY_CHARACTER_IDENTITY_MAX_CHARS,
  PRIMARY_CHARACTER_NAME_MAX_CHARS,
  SCENE_MOTION_PROMPT_MAX_CHARS,
  SCENE_NARRATION_MAX_CHARS,
  SCENE_ON_SCREEN_TEXT_MAX_CHARS,
  SCENE_PASTE_PROMPT_MAX_CHARS,
  SCENE_VISUAL_PROMPT_MAX_CHARS,
  SCENE_VOICE_DIRECTION_MAX_CHARS,
  SHORT_PACKAGE_IMAGE_PROMPT_MAX_CHARS,
  VIDEO_CHAPTER_VISUAL_PROMPT_MAX_CHARS,
} from "./scene-field-limits";

/**
 * Normalized YouTube Short draft — convergence contract for:
 *   Manual prompt ─┐
 *                  ├→ YouTube Short channel → Renderer
 *   Content atom ──┘
 *
 * Package-level script remains the master script. Scene narration is the
 * spoken line for that scene only (not a full-script duplicate).
 */

export const youtubeShortDraftProvenanceSchema = z.discriminatedUnion(
  "source",
  [
    z.object({
      source: z.literal("atom"),
      atomId: z.string().min(1),
      atomRevision: z.number().int().positive(),
    }),
    z.object({
      source: z.literal("manual"),
      manualDraftId: z.string().min(1),
      companyId: z.string().min(1),
    }),
  ]
);

export const youtubeShortSceneAssetTypeSchema = z.enum(["image", "video"]);

/**
 * Short-level recurring character (WHO). Optional — older bundles omit it.
 * Scenes link via characterId; identity is not copied into every scene field.
 */
export const primaryCharacterSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().max(PRIMARY_CHARACTER_NAME_MAX_CHARS),
  identityPrompt: z.string().max(PRIMARY_CHARACTER_IDENTITY_MAX_CHARS),
  continuityPrompt: z.string().max(PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS),
  referenceImageUrl: z.string().url().optional(),
  referenceAssetRef: z.string().min(1).max(2000).optional(),
  status: z.enum(["draft", "locked"]),
  updatedAt: z.string().datetime().optional(),
});

/**
 * A scene carries the recurring character only when it links to the Short-level
 * profile. No link → no identity / continuity conditioning for that scene, so a
 * product macro or text slide stays free of the presenter.
 */
export function isSceneCharacterLinked(
  scene: { characterId?: string },
  character: { id: string } | undefined
): boolean {
  const link = scene.characterId?.trim() ?? "";
  const id = character?.id.trim() ?? "";
  return link.length > 0 && link === id;
}

/**
 * Product scene-count bounds for Short packages (canonical draft + format).
 * Manual scaffolding may create empty scenes within this range.
 */
export const YOUTUBE_SHORT_SCENE_COUNT_MIN = 2 as const;
export const YOUTUBE_SHORT_SCENE_COUNT_MAX = 12 as const;

/** Per-scene OST clock, seconds from scene start. Omit = default stagger/hold. */
export const ostCueSecondsSchema = z
  .number()
  .finite()
  .nonnegative()
  .max(YOUTUBE_SHORT_SCENE_DURATION_MAX_SECONDS);

/** Sparse edit — `null` clears the override back to default timing. */
export const ostCueSecondsEditSchema = ostCueSecondsSchema.nullable();

export const ostTitleColorPresetSchema = z.enum([
  "sage",
  "yellow",
  "red",
  "cream",
  "cyan",
]);

/** Sparse edit — `null` clears back to the default title color. */
export const ostTitleColorEditSchema = ostTitleColorPresetSchema.nullable();

/** Custom title overlay — `#RRGGBB` only. */
export const ostTitleColorHexSchema = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, "expected #RRGGBB")
  .transform((value) => value.toUpperCase());

/** Sparse edit — `null` clears the custom hex (preset wins). */
export const ostTitleColorHexEditSchema = ostTitleColorHexSchema.nullable();

export const ostHeadlineWeightSchema = z.enum(["regular", "bold"]);
export const ostHeadlineSizeSchema = z.enum(["s", "m", "l"]);

export const ostHeadlineSchema = z.object({
  text: z.string().max(129),
  appearAfterSeconds: ostCueSecondsSchema.optional().nullable(),
  hideAtSeconds: ostCueSecondsSchema.optional().nullable(),
  color: ostTitleColorPresetSchema.optional().nullable(),
  colorHex: ostTitleColorHexSchema.optional().nullable(),
  weight: ostHeadlineWeightSchema.optional().nullable(),
  size: ostHeadlineSizeSchema.optional().nullable(),
});

export const ostHeadlinesSchema = z
  .tuple([ostHeadlineSchema, ostHeadlineSchema])
  .superRefine((pair, ctx) => {
    const joined = [pair[0].text.trim(), pair[1].text.trim()]
      .filter(Boolean)
      .join("\n");
    if (joined.length > SCENE_ON_SCREEN_TEXT_MAX_CHARS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "headlines exceed on-screen text cap",
      });
    }
  });

/** Sparse edit — `null` clears the two-headline SoT back to the blob. */
export const ostHeadlinesEditSchema = ostHeadlinesSchema.nullable();

export const youtubeShortDraftSceneSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative(),
  durationSeconds: z
    .number()
    .positive()
    .max(YOUTUBE_SHORT_SCENE_DURATION_MAX_SECONDS),
  /** Empty allowed for Manual scaffolding (Phase 3D). */
  narration: z.string().max(SCENE_NARRATION_MAX_CHARS),
  /** TTS delivery notes — not spoken. */
  voiceDirection: z.string().max(SCENE_VOICE_DIRECTION_MAX_CHARS).optional(),
  onScreenText: z.string().max(SCENE_ON_SCREEN_TEXT_MAX_CHARS).optional(),
  ostAppearAfterSeconds: ostCueSecondsSchema.optional(),
  ostHideAtSeconds: ostCueSecondsSchema.optional(),
  ostTitleColor: ostTitleColorPresetSchema.optional(),
  ostTitleColorHex: ostTitleColorHexSchema.optional(),
  ostHeadlines: ostHeadlinesSchema.optional(),
  /** Empty allowed for Manual scaffolding (Phase 3D). */
  visualPrompt: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS),
  assetType: youtubeShortSceneAssetTypeSchema.default("image"),
});

/**
 * Complete scene production snapshot stored on generatedBaseline.scenes.
 * Every scene id present at generate time gets a full entry.
 * Empty strings allowed for Manual empty-scene scaffolding.
 */
export const youtubeShortDurableSceneBaselineSchema = z.object({
  visualPrompt: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS),
  narration: z.string().max(SCENE_NARRATION_MAX_CHARS),
  voiceDirection: z.string().max(SCENE_VOICE_DIRECTION_MAX_CHARS).optional(),
  onScreenText: z.string().max(SCENE_ON_SCREEN_TEXT_MAX_CHARS).optional(),
  ostAppearAfterSeconds: ostCueSecondsSchema.optional(),
  ostHideAtSeconds: ostCueSecondsSchema.optional(),
  ostTitleColor: ostTitleColorPresetSchema.optional(),
  ostTitleColorHex: ostTitleColorHexSchema.optional(),
  ostHeadlines: ostHeadlinesSchema.optional(),
  motionPrompt: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS).optional(),
  assetType: youtubeShortSceneAssetTypeSchema,
  /** Link to Short-level primaryCharacter.id when present. */
  characterId: z.string().min(1).max(80).optional(),
});

/**
 * Field-level partial override for one scene (durableEdits.scenes[id]).
 * At least one field must be present (empty string counts as set).
 */
export const youtubeShortDurableSceneEditSchema = z
  .object({
    visualPrompt: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS).optional(),
    narration: z.string().max(SCENE_NARRATION_MAX_CHARS).optional(),
    voiceDirection: z.string().max(SCENE_VOICE_DIRECTION_MAX_CHARS).optional(),
    onScreenText: z.string().max(SCENE_ON_SCREEN_TEXT_MAX_CHARS).optional(),
    ostAppearAfterSeconds: ostCueSecondsEditSchema.optional(),
    ostHideAtSeconds: ostCueSecondsEditSchema.optional(),
    ostTitleColor: ostTitleColorEditSchema.optional(),
    ostTitleColorHex: ostTitleColorHexEditSchema.optional(),
    ostHeadlines: ostHeadlinesEditSchema.optional(),
    motionPrompt: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS).optional(),
    assetType: youtubeShortSceneAssetTypeSchema.optional(),
    /** Empty string = explicitly unlinked (scene has no character). */
    characterId: z.string().max(80).optional(),
    /** Scene narrator override. Empty / omitted follows the project narrator. */
    narratorVoice: z.string().max(40).optional(),
  })
  .refine(
    (value) =>
      value.visualPrompt !== undefined ||
      value.narration !== undefined ||
      value.voiceDirection !== undefined ||
      value.onScreenText !== undefined ||
      value.ostAppearAfterSeconds !== undefined ||
      value.ostHideAtSeconds !== undefined ||
      value.ostTitleColor !== undefined ||
      value.ostTitleColorHex !== undefined ||
      value.ostHeadlines !== undefined ||
      value.motionPrompt !== undefined ||
      value.assetType !== undefined ||
      value.characterId !== undefined ||
      value.narratorVoice !== undefined,
    { message: "scene edit must include at least one field" }
  );

/**
 * Complete scene fields returned by Paste Prompt ingestion (review before save).
 * Same canonical field definitions as durable scene baseline / edits — not a
 * parallel schema family. motionPrompt optional (omit / empty for image briefs).
 */
export const youtubeShortSceneIngestExtractSchema = z.object({
  /** Empty allowed on Path B (operator-uploaded still). */
  visualPrompt: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS),
  narration: z.string().min(1).max(SCENE_NARRATION_MAX_CHARS),
  voiceDirection: z.string().max(SCENE_VOICE_DIRECTION_MAX_CHARS).optional(),
  /** Empty string allowed — scene may ship with no burned-in titles. */
  onScreenText: z.string().max(SCENE_ON_SCREEN_TEXT_MAX_CHARS),
  assetType: youtubeShortSceneAssetTypeSchema,
  motionPrompt: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS).optional(),
  extractionMode: z.enum(["deterministic", "llm"]).optional(),
});

/** Strict OpenAI json_schema for unlabeled LLM scene prompt ingestion. */
export const YOUTUBE_SHORT_SCENE_INGEST_JSON_SCHEMA = {
  name: "youtube_short_scene_ingest",
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "visualPrompt",
      "narration",
      "voiceDirection",
      "onScreenText",
      "assetType",
      "motionPrompt",
    ],
    properties: {
      visualPrompt: { type: "string" },
      narration: { type: "string" },
      /** TTS delivery notes only — never spoken. Empty when absent. */
      voiceDirection: { type: "string" },
      onScreenText: { type: "string" },
      assetType: { type: "string", enum: ["image", "video"] },
      /** Empty string when assetType is image and no motion is needed. */
      motionPrompt: { type: "string" },
    },
  },
} as const;

/**
 * Durable edits persisted on the Short format package inside the existing
 * ContentProductionBundle. Package-level fields and scene overrides are all
 * optional so PATCH can send sparse updates; the service merges into existing
 * durableEdits (never replaces the whole scenes map blindly).
 */
export const youtubeShortDurableEditsSchema = z
  .object({
    imagePrompt: z
      .string()
      .min(1)
      .max(SHORT_PACKAGE_IMAGE_PROMPT_MAX_CHARS)
      .optional(),
    voiceoverPrompt: z.string().min(1).max(2000).optional(),
    script: z.string().min(1).max(6000).optional(),
    /** Project-level visual continuity instruction (Manual). */
    globalVisualStyle: z.string().max(2000).optional(),
    /** Short-level recurring character (WHO). */
    primaryCharacter: primaryCharacterSchema.optional(),
    /** Project narrator. Omitted → Achird at read time. */
    narratorVoice: z.string().max(40).optional(),
    scenes: z
      .record(z.string().min(1), youtubeShortDurableSceneEditSchema)
      .optional(),
  })
  .refine(
    (value) =>
      value.imagePrompt !== undefined ||
      value.voiceoverPrompt !== undefined ||
      value.script !== undefined ||
      value.globalVisualStyle !== undefined ||
      value.primaryCharacter !== undefined ||
      value.narratorVoice !== undefined ||
      (value.scenes != null && Object.keys(value.scenes).length > 0),
    { message: "edits must include at least one field" }
  );

/**
 * Recoverable generate snapshot. Package prompt fields are complete; scenes
 * map is a complete snapshot keyed by stable scene id.
 */
export const youtubeShortGeneratedBaselineSchema = z.object({
  imagePrompt: z.string().min(1).max(SHORT_PACKAGE_IMAGE_PROMPT_MAX_CHARS),
  voiceoverPrompt: z.string().min(1).max(2000),
  script: z.string().min(1).max(6000),
  globalVisualStyle: z.string().max(2000).optional(),
  primaryCharacter: primaryCharacterSchema.optional(),
  scenes: z.record(z.string().min(1), youtubeShortDurableSceneBaselineSchema),
});

/** Cohesive Manual scene-structure action (increase / add / insert / remove / clear one). */
export const youtubeShortSceneStructureActionSchema = z
  .object({
    /** Target scene count — increase only (server enforces ≥ current). */
    setCount: z
      .number()
      .int()
      .min(YOUTUBE_SHORT_SCENE_COUNT_MIN)
      .max(YOUTUBE_SHORT_SCENE_COUNT_MAX)
      .optional(),
    addScene: z.literal(true).optional(),
    /** Insert one empty scene after this stable id (storyboard mid-board). */
    insertAfterSceneId: z.string().min(1).optional(),
    removeSceneId: z.string().min(1).optional(),
    /** Blank shell at same index (new id); count unchanged. */
    clearSceneId: z.string().min(1).optional(),
  })
  .refine(
    (value) => {
      const keys = [
        value.setCount !== undefined,
        value.addScene === true,
        value.insertAfterSceneId !== undefined,
        value.removeSceneId !== undefined,
        value.clearSceneId !== undefined,
      ].filter(Boolean);
      return keys.length === 1;
    },
    {
      message:
        "sceneStructure requires exactly one of setCount, addScene, insertAfterSceneId, removeSceneId, clearSceneId",
    }
  );

export const youtubeShortDraftSchema = z.object({
  formatId: z.literal("youtube_short"),
  aspectRatio: z.literal("9:16"),
  title: z.string().min(1).max(100),
  hook: z.string().min(1).max(280),
  script: z.string().min(1).max(6000),
  /** Actual summed scene duration; must be ≤ policy MAX. */
  durationSeconds: z
    .number()
    .positive()
    .max(YOUTUBE_SHORT_DURATION_MAX_SECONDS),
  /**
   * Generation / product aim. Defaults to MarketMonth initial default (60s),
   * not the policy ceiling.
   */
  targetDurationSeconds: z
    .number()
    .positive()
    .max(YOUTUBE_SHORT_DURATION_MAX_SECONDS)
    .default(YOUTUBE_SHORT_DURATION_DEFAULT_SECONDS),
  scenes: z
    .array(youtubeShortDraftSceneSchema)
    .min(YOUTUBE_SHORT_SCENE_COUNT_MIN)
    .max(YOUTUBE_SHORT_SCENE_COUNT_MAX),
  imagePrompt: z.string().min(1).max(SHORT_PACKAGE_IMAGE_PROMPT_MAX_CHARS),
  voiceoverPrompt: z.string().min(1).max(2000),
  audienceAction: z.string().min(1).max(280).optional(),
  provenance: youtubeShortDraftProvenanceSchema,
});

export type YouTubeShortDraftProvenance = z.infer<
  typeof youtubeShortDraftProvenanceSchema
>;
export type YouTubeShortSceneAssetType = z.infer<
  typeof youtubeShortSceneAssetTypeSchema
>;
export type PrimaryCharacter = z.infer<typeof primaryCharacterSchema>;
export type YouTubeShortDraftScene = z.infer<typeof youtubeShortDraftSceneSchema>;
export type YouTubeShortDurableSceneBaseline = z.infer<
  typeof youtubeShortDurableSceneBaselineSchema
>;
export type YouTubeShortDurableSceneEdit = z.infer<
  typeof youtubeShortDurableSceneEditSchema
>;
export type YouTubeShortSceneIngestExtract = z.infer<
  typeof youtubeShortSceneIngestExtractSchema
>;
export type YouTubeShortDurableEdits = z.infer<
  typeof youtubeShortDurableEditsSchema
>;
export type YouTubeShortGeneratedBaseline = z.infer<
  typeof youtubeShortGeneratedBaselineSchema
>;
export type YouTubeShortSceneStructureAction = z.infer<
  typeof youtubeShortSceneStructureActionSchema
>;
export type YouTubeShortDraft = z.infer<typeof youtubeShortDraftSchema>;
