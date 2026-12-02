import { z } from "zod";

import { YOUTUBE_SHORT_DURATION_MAX_SECONDS } from "@/brain/channels/youtube-short/duration-policy";
import { packageFinalShortStateSchema } from "@/brain/channels/youtube-short/package-final-short-state";
import { sceneComposedVideoStateSchema } from "@/brain/channels/youtube-short/scene-composed-video-state";
import { sceneRenderStateSchema } from "@/brain/channels/youtube-short/scene-render-state";
import { sceneVideoStateSchema } from "@/brain/channels/youtube-short/scene-video-state";
import { sceneVoiceStateSchema } from "@/brain/channels/youtube-short/scene-voice-state";
import {
  SCENE_NARRATION_MAX_CHARS,
  SCENE_ON_SCREEN_TEXT_MAX_CHARS,
  SCENE_VISUAL_PROMPT_MAX_CHARS,
  SCENE_VOICE_DIRECTION_MAX_CHARS,
  SHORT_PACKAGE_IMAGE_PROMPT_MAX_CHARS,
  VIDEO_CHAPTER_VISUAL_PROMPT_MAX_CHARS,
  YOUTUBE_SHORT_SCENE_COUNT_MAX,
  YOUTUBE_SHORT_SCENE_COUNT_MIN,
  ostHeadlinesSchema,
  ostTitleColorHexSchema,
  ostTitleColorPresetSchema,
  primaryCharacterSchema,
  youtubeShortDurableEditsSchema,
  youtubeShortGeneratedBaselineSchema,
  youtubeShortSceneAssetTypeSchema,
} from "@/brain/channels/youtube-short/youtube-short-draft";

export const packageStatusSchema = z.enum([
  "not_started",
  "generating",
  "draft",
  "research_required",
  "ready_for_review",
  "approved",
  "failed",
]);

export type PackageStatus = z.infer<typeof packageStatusSchema>;

export const generationMetaSchema = z.object({
  provider: z.string().optional(),
  model: z.string().optional(),
  templateVersion: z.string().min(1),
  adapterVersion: z.string().min(1),
  generatedAt: z.string().optional(),
  idempotencyKey: z.string().min(1),
});

export const sceneCardSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative(),
  durationSeconds: z.number().positive(),
  /** Empty allowed for Short Manual scaffolding (Phase 3D). */
  narration: z.string().max(SCENE_NARRATION_MAX_CHARS),
  /**
   * TTS delivery / performance notes (not spoken). Optional on older bundles.
   */
  voiceDirection: z.string().max(SCENE_VOICE_DIRECTION_MAX_CHARS).optional(),
  onScreenText: z.string().max(SCENE_ON_SCREEN_TEXT_MAX_CHARS).optional(),
  /** Seconds from scene start before the title begins entering. Omit = default. */
  ostAppearAfterSeconds: z.number().finite().nonnegative().optional(),
  /** Seconds from scene start when the title starts fading out. Omit = hold to end. */
  ostHideAtSeconds: z.number().finite().nonnegative().optional(),
  /** Shorts title color preset. Omit = sage. */
  ostTitleColor: ostTitleColorPresetSchema.optional(),
  /** Custom title overlay hex. Wins over ostTitleColor when set. */
  ostTitleColorHex: ostTitleColorHexSchema.optional(),
  /** Two independently timed headlines. Present → title SoT. */
  ostHeadlines: ostHeadlinesSchema.optional(),
  /** Empty allowed for Short Manual scaffolding (Phase 3D). */
  visualPrompt: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS),
  /**
   * Durable Veo motion instructions (Short Asset Type = Video).
   * Optional on older bundles / image scenes.
   */
  motionPrompt: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS).optional(),
  /** Short production asset kind; omitted on Video scenes. */
  assetType: youtubeShortSceneAssetTypeSchema.optional(),
  /**
   * Link to Short-level primaryCharacter.id. Optional — older bundles omit it.
   * Multiple scenes may share the same characterId.
   */
  characterId: z.string().min(1).max(80).optional(),
  /** Scene-only narrator override. Absent → project narrator. */
  narratorVoice: z.string().max(40).optional(),
  transition: z.string().max(80).optional(),
  chapterId: z.string().optional(),
  /**
   * Provider-neutral per-scene render state (Phase 4A+). Optional for
   * backward-compatible reads of older bundles.
   */
  render: sceneRenderStateSchema.optional(),
  /**
   * Optional Scene voiceover (one-scene spike). Absent on older bundles.
   */
  voice: sceneVoiceStateSchema.optional(),
  /**
   * Optional Veo image-to-video clip. Absent on older bundles.
   * Does not replace render (still) or voice.
   */
  video: sceneVideoStateSchema.optional(),
  /**
   * Optional composed Short MP4 (still + title + voice). Absent on older bundles.
   * Distinct from video (Veo motion).
   */
  composedVideo: sceneComposedVideoStateSchema.optional(),
});

export const youtubeShortFormatPackageSchema = z.object({
  id: z.string().min(1),
  atomId: z.string().min(1),
  atomRevision: z.number().int().positive(),
  formatId: z.literal("youtube_short"),
  status: packageStatusSchema,
  title: z.string().min(1).max(100),
  /** Total duration; ceiling from canonical Short duration policy (not a local constant). */
  durationSeconds: z
    .number()
    .positive()
    .max(YOUTUBE_SHORT_DURATION_MAX_SECONDS),
  aspectRatio: z.literal("9:16"),
  hook: z.string().min(1).max(280),
  voiceoverPrompt: z.string().min(1).max(2000),
  imagePrompt: z.string().min(1).max(SHORT_PACKAGE_IMAGE_PROMPT_MAX_CHARS),
  script: z.string().min(1).max(6000),
  /**
   * Effective project-level visual continuity (merged from durable / baseline).
   */
  globalVisualStyle: z.string().max(2000).optional(),
  /**
   * Short-level recurring character (WHO). Optional — older bundles omit it.
   * Effective value merges durableEdits over generatedBaseline.
   */
  primaryCharacter: primaryCharacterSchema.optional(),
  scenes: z
    .array(sceneCardSchema)
    .min(YOUTUBE_SHORT_SCENE_COUNT_MIN)
    .max(YOUTUBE_SHORT_SCENE_COUNT_MAX),
  caption: z.string().max(500).optional(),
  audienceAction: z.string().min(1).max(280),
  brandBridge: z.string().max(280).optional(),
  disclaimer: z.string().max(280).optional(),
  evidenceRefs: z.array(z.string()),
  unresolvedResearch: z.array(z.string()),
  warnings: z.array(z.string()),
  generation: generationMetaSchema,
  /**
   * Last generate snapshot (package prompts + complete per-scene production
   * fields) — recoverable after durable edits / reset.
   */
  generatedBaseline: youtubeShortGeneratedBaselineSchema.optional(),
  /**
   * Sparse durable overrides. Package fields and scene entries are partial;
   * effective values merge field-by-field over generatedBaseline.
   */
  durableEdits: youtubeShortDurableEditsSchema.optional(),
  /**
   * Assembled multi-scene Short MP4 (ordered concat of scene composedVideos).
   * Optional — absent on older bundles.
   */
  finalShort: packageFinalShortStateSchema.optional(),
  /**
   * Bumped on clean-slate / scene-structure mutations. Media persists CAS against
   * this so late in-flight renders cannot overwrite a wiped package.
   */
  studioGeneration: z.number().int().nonnegative().optional(),
});

export const videoChapterSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative(),
  title: z.string().min(1).max(120),
  durationSeconds: z.number().positive(),
  narration: z.string().min(1).max(4000),
  /** Unchanged by Phase 3F scene visual expansion. */
  visualPrompt: z.string().min(1).max(VIDEO_CHAPTER_VISUAL_PROMPT_MAX_CHARS),
  keyPoint: z.string().min(1).max(280),
});

export const youtubeVideoFormatPackageSchema = z.object({
  id: z.string().min(1),
  atomId: z.string().min(1),
  atomRevision: z.number().int().positive(),
  formatId: z.literal("youtube_video"),
  status: packageStatusSchema,
  title: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  durationSeconds: z.number().positive().max(900),
  aspectRatio: z.literal("16:9"),
  openingHook: z.string().min(1).max(400),
  voiceoverPrompt: z.string().min(1).max(4000),
  imagePrompt: z.string().min(1).max(800),
  script: z.string().min(1).max(20000),
  chapters: z.array(videoChapterSchema).min(2).max(10),
  scenes: z.array(sceneCardSchema).min(3).max(24),
  thumbnailPrompt: z.string().max(800).optional(),
  audienceAction: z.string().min(1).max(280),
  brandBridge: z.string().max(280).optional(),
  disclaimer: z.string().max(280).optional(),
  evidenceRefs: z.array(z.string()),
  unresolvedResearch: z.array(z.string()),
  warnings: z.array(z.string()),
  generation: generationMetaSchema,
});

export const contentFormatPackageSchema = z.discriminatedUnion("formatId", [
  youtubeShortFormatPackageSchema,
  youtubeVideoFormatPackageSchema,
]);

export type SceneCard = z.infer<typeof sceneCardSchema>;
export type YouTubeShortFormatPackage = z.infer<
  typeof youtubeShortFormatPackageSchema
>;
export type YouTubeVideoFormatPackage = z.infer<
  typeof youtubeVideoFormatPackageSchema
>;
export type ContentFormatPackage = z.infer<typeof contentFormatPackageSchema>;

export const contentProductionBundleSchema = z.object({
  atomId: z.string().min(1),
  atomRevision: z.number().int().positive(),
  buildKey: z.string().min(1),
  companyId: z.string().min(1),
  packages: z.array(contentFormatPackageSchema).min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type ContentProductionBundle = z.infer<
  typeof contentProductionBundleSchema
>;
