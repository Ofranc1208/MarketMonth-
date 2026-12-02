import { z } from "zod";

import { SCENE_VISUAL_PROMPT_MAX_CHARS } from "./scene-field-limits";
import { sceneRenderErrorSchema } from "./scene-render-state";

/** Durable motion that came from operator file upload, not H3/Veo. */
export const OPERATOR_VIDEO_PROVIDER = "operator_import" as const;

/**
 * Per-scene Veo motion clip (image-to-video). Optional on older bundles.
 * Does not replace scene.render (still) or scene.voice.
 *
 * Latest attempt lives on the flattened fields (`status`, `error`, …).
 * Last-good clip is nested so a failed retry cannot wipe or mislabel it.
 */
export const sceneVideoStatusSchema = z.enum([
  "idle",
  "running",
  "succeeded",
  "stale",
  "failed",
  "stubbed",
]);

export const lastSuccessfulVideoAssetSchema = z.object({
  assetRef: z.string().min(1).max(2000).optional(),
  assetUrl: z.string().url().optional(),
  mimeType: z.string().min(1).max(80).optional(),
  durationSeconds: z.number().positive().optional(),
  sourceImageRef: z.string().min(1).max(2000).optional(),
  sourceImageUrl: z.string().url().optional(),
  sourceRevision: z.string().min(1).max(128).optional(),
  promptUsed: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS).optional(),
  motionPromptUsed: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS).optional(),
  createdAt: z.string().datetime().optional(),
  storageProvider: z.string().min(1).max(64).optional(),
  storageFileId: z.string().min(1).max(256).optional(),
  sourceStorageFileId: z.string().min(1).max(256).optional(),
  model: z.string().min(1).max(128).optional(),
});

/**
 * Operator approval of the last-good clip against a specific still + motion
 * prompt. Scoped on purpose: when either input changes again the pin stops
 * matching, so genuine drift is still reported.
 */
export const operatorAcceptedMotionSchema = z.object({
  stillUrl: z.string().url().optional(),
  stillRef: z.string().min(1).max(2000).optional(),
  motionPrompt: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS).optional(),
  acceptedAt: z.string().datetime().optional(),
});

export const sceneVideoLatestAttemptSchema = z.object({
  status: sceneVideoStatusSchema.optional(),
  operationId: z.string().min(1).max(512).optional(),
  startedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  providerReason: z.string().max(400).optional(),
  errorCode: z.string().min(1).max(80).optional(),
  retryable: z.boolean().optional(),
  emptyGenerationAttempts: z.number().int().nonnegative().optional(),
  emptyGenerationRevision: z.string().min(1).max(128).optional(),
  audioProcessingAttempts: z.number().int().nonnegative().optional(),
  audioProcessingRevision: z.string().min(1).max(128).optional(),
});

export const sceneVideoStateSchema = z.object({
  status: sceneVideoStatusSchema,
  provider: z.string().min(1).max(64).optional(),
  model: z.string().min(1).max(128).optional(),
  assetRef: z.string().min(1).max(2000).optional(),
  assetUrl: z.string().url().optional(),
  mimeType: z.string().min(1).max(80).optional(),
  /** Duration requested from the provider (supported Veo bucket). */
  requestedDurationSeconds: z.number().positive().optional(),
  /**
   * Actual motion duration (provider-reported or probed).
   * Compose pads to voice when this is shorter than `scene.voice.durationSeconds`.
   */
  durationSeconds: z.number().positive().optional(),
  resolution: z.string().min(1).max(16).optional(),
  promptUsed: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS).optional(),
  sourceImageUrl: z.string().url().optional(),
  sourceImageRef: z.string().min(1).max(2000).optional(),
  storageProvider: z.string().min(1).max(64).optional(),
  storageFileId: z.string().min(1).max(256).optional(),
  sourceStorageFileId: z.string().min(1).max(256).optional(),
  /** Content revision at prepare time — blocks stale success attach. */
  sourceRevision: z.string().min(1).max(128).optional(),
  error: sceneRenderErrorSchema.optional(),
  attempt: z.number().int().nonnegative().optional(),
  requestedAt: z.string().datetime().optional(),
  startedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
  lastSuccessfulAsset: lastSuccessfulVideoAssetSchema.optional(),
  latestAttempt: sceneVideoLatestAttemptSchema.optional(),
  operatorAcceptedAsset: operatorAcceptedMotionSchema.optional(),
  budgetLimit: z.number().int().nonnegative().optional(),
  budgetUsed: z.number().int().nonnegative().optional(),
  budgetDay: z.string().min(1).max(16).optional(),
});

export type SceneVideoState = z.infer<typeof sceneVideoStateSchema>;
export type SceneVideoStatus = z.infer<typeof sceneVideoStatusSchema>;
export type LastSuccessfulVideoAsset = z.infer<
  typeof lastSuccessfulVideoAssetSchema
>;
export type SceneVideoLatestAttempt = z.infer<
  typeof sceneVideoLatestAttemptSchema
>;
export type OperatorAcceptedMotion = z.infer<
  typeof operatorAcceptedMotionSchema
>;
