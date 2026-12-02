import { z } from "zod";

import {
  normalizeOstHeadlinesStamp,
  normalizeOstTitleColorHex,
  resolveOstTitleColorPreset,
  type OstHeadline,
  type OstTitleColorPreset,
} from "@/brain/content-studio/on-screen-text-spec";

import { sceneRenderErrorSchema } from "./scene-render-state";

/**
 * Per-scene composed Short MP4 (still + title + voice). Optional on older bundles.
 * Distinct from scene.video (Veo motion) and scene.render (still).
 */
export const sceneComposedVideoStatusSchema = z.enum([
  "idle",
  "running",
  "succeeded",
  "stale",
  "failed",
  "stubbed",
]);

export const sceneComposedVideoStateSchema = z.object({
  status: sceneComposedVideoStatusSchema,
  provider: z.string().min(1).max(64).optional(),
  compositor: z.string().min(1).max(64).optional(),
  assetRef: z.string().min(1).max(2000).optional(),
  assetUrl: z.string().url().optional(),
  mimeType: z.string().min(1).max(80).optional(),
  /** Present when measured/verified; omit = Unverified. */
  durationSeconds: z.number().positive().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  /** Still plate URL (compat / always the scene.render still). */
  sourceImageUrl: z.string().url().optional(),
  /** Actual FFmpeg visual plate URL (still or motion). */
  sourceVisualUrl: z.string().url().optional(),
  sourceVoiceUrl: z.string().url().optional(),
  voiceScriptUsed: z.string().max(1200).optional(),
  onScreenTextUsed: z.string().max(2000).optional(),
  /** Appear-after cue burned into the MP4. Omit = default timing. */
  ostAppearAfterUsed: z.number().finite().nonnegative().optional(),
  /** Hide-at cue burned into the MP4. Omit = hold almost to voice end. */
  ostHideAtUsed: z.number().finite().nonnegative().optional(),
  /** Title color preset burned into the MP4. */
  ostTitleColorUsed: z
    .enum(["sage", "yellow", "red", "cream", "cyan"])
    .optional(),
  /** Custom title hex burned into the MP4. */
  ostTitleColorHexUsed: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
  /** Normalized two-headline stamp burned into the MP4. Omit = legacy blob. */
  ostHeadlinesUsed: z.string().max(4000).optional(),
  /** OST layout/typography version used at compose time. Bump → stale. */
  ostLayoutVersion: z.number().int().positive().optional(),
  /** OST animation preset used at compose time. */
  ostAnimationPreset: z.string().min(1).max(64).optional(),
  storageProvider: z.string().min(1).max(64).optional(),
  storageFileId: z.string().min(1).max(256).optional(),
  /** Content revision at prepare time — blocks stale success attach. */
  sourceRevision: z.string().min(1).max(128).optional(),
  error: sceneRenderErrorSchema.optional(),
  attempt: z.number().int().nonnegative().optional(),
  requestedAt: z.string().datetime().optional(),
  startedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export type SceneComposedVideoState = z.infer<
  typeof sceneComposedVideoStateSchema
>;
export type SceneComposedVideoStatus = z.infer<
  typeof sceneComposedVideoStatusSchema
>;

export function ostCuePersistFields(cues: {
  ostAppearAfterSeconds?: number | null;
  ostHideAtSeconds?: number | null;
  ostTitleColor?: string | null;
  ostTitleColorHex?: string | null;
  ostHeadlines?: readonly OstHeadline[] | null;
}): {
  ostAppearAfterUsed?: number;
  ostHideAtUsed?: number;
  ostTitleColorUsed?: OstTitleColorPreset;
  ostTitleColorHexUsed?: string;
  ostHeadlinesUsed?: string;
} {
  const customHex = normalizeOstTitleColorHex(cues.ostTitleColorHex);
  const headlinesStamp = normalizeOstHeadlinesStamp(cues.ostHeadlines);
  return {
    ...(cues.ostAppearAfterSeconds != null
      ? { ostAppearAfterUsed: cues.ostAppearAfterSeconds }
      : {}),
    ...(cues.ostHideAtSeconds != null
      ? { ostHideAtUsed: cues.ostHideAtSeconds }
      : {}),
    ostTitleColorUsed: resolveOstTitleColorPreset(cues.ostTitleColor),
    ...(customHex ? { ostTitleColorHexUsed: customHex } : {}),
    ...(headlinesStamp ? { ostHeadlinesUsed: headlinesStamp } : {}),
  };
}
