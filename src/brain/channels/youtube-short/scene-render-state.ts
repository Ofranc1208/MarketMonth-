import { z } from "zod";

import { SCENE_VISUAL_PROMPT_MAX_CHARS } from "./scene-field-limits";

/**
 * Durable per-scene render state on the Short production package.
 * Optional — absent fields remain readable on older bundles.
 */
export const sceneRenderErrorSchema = z.object({
  code: z.string().min(1).max(80),
  message: z.string().min(1).max(500),
  retryable: z.boolean(),
  /** Upstream provider reason when distinct from operator copy. */
  providerReason: z.string().max(400).optional(),
});

/** Durable still that came from operator file upload, not Gemini. */
export const OPERATOR_STILL_PROVIDER = "operator_import" as const;

export const sceneRenderStatusSchema = z.enum([
  "idle",
  "queued",
  "running",
  "dry_run_succeeded",
  "succeeded",
  "stale",
  "failed",
]);

export const sceneRenderStateSchema = z.object({
  status: sceneRenderStatusSchema,
  requestId: z.string().min(1).max(128).optional(),
  jobId: z.string().min(1).max(128).optional(),
  mode: z.enum(["dry_run", "live"]).optional(),
  provider: z.string().min(1).max(64).optional(),
  mediaKind: z.literal("image").optional(),
  promptHash: z.string().min(8).max(128).optional(),
  sourceRevision: z.union([z.string().min(1).max(128), z.number()]).optional(),
  /** Soft-compare for client reuse (mirrors voice.scriptUsed). */
  visualPromptUsed: z.string().max(SCENE_VISUAL_PROMPT_MAX_CHARS).optional(),
  assetTypeUsed: z.enum(["image", "video"]).optional(),
  attempt: z.number().int().nonnegative().optional(),
  assetRef: z.string().min(1).max(2000).optional(),
  assetUrl: z.string().url().optional(),
  mimeType: z.string().min(1).max(80).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  storageProvider: z.string().min(1).max(64).optional(),
  storageFileId: z.string().min(1).max(256).optional(),
  error: sceneRenderErrorSchema.optional(),
  requestedAt: z.string().datetime().optional(),
  startedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export type SceneRenderState = z.infer<typeof sceneRenderStateSchema>;
export type SceneRenderStatus = z.infer<typeof sceneRenderStatusSchema>;
