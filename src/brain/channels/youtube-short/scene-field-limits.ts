/**
 * Single source of truth for Manual Short scene field size policy.
 * Imported by Zod schemas, ingest prompt text, paste gate, and Studio UI hints.
 *
 * Paste source must cover a max-filled labeled package: CHARACTER* + visual +
 * narration + voice direction + OST + asset type + motion + section headers/whitespace.
 */

/** Short-level Character Profile field ceilings (WHO layer). */
export const PRIMARY_CHARACTER_NAME_MAX_CHARS = 80 as const;
export const PRIMARY_CHARACTER_IDENTITY_MAX_CHARS = 4_000 as const;
export const PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS = 4_000 as const;

/** Canonical scene visualPrompt (ingest extract, durable, draft, sceneCard). */
export const SCENE_VISUAL_PROMPT_MAX_CHARS = 20_000 as const;

/**
 * Durable Veo motion / action instructions (Asset Type = Video).
 * Cap matches visualPrompt — action + identity locks, not a second plate essay.
 */
export const SCENE_MOTION_PROMPT_MAX_CHARS = SCENE_VISUAL_PROMPT_MAX_CHARS;

/** Spoken narration for one scene. */
export const SCENE_NARRATION_MAX_CHARS = 1_200 as const;

/**
 * Performance / delivery notes for TTS (not spoken).
 * Separate from narration so style never contaminates scriptUsed.
 */
export const SCENE_VOICE_DIRECTION_MAX_CHARS = 800 as const;

/** On-screen text / caption overlay for one scene. */
export const SCENE_ON_SCREEN_TEXT_MAX_CHARS = 250 as const;

/**
 * Pasted labeled/unlabeled scene package (Paste Prompt modal → ingest).
 * Sized for CHARACTER + max scene fields + labeled-header overhead.
 * Safety ceiling only — per-field caps still apply after parse.
 */
export const SCENE_PASTE_PROMPT_MAX_CHARS = 64_000 as const;

/**
 * Package-level Short imagePrompt (Visual metaphor) — intentionally separate
 * from scene visualPrompt. Do not raise with Phase 3F scene expansion.
 */
export const SHORT_PACKAGE_IMAGE_PROMPT_MAX_CHARS = 800 as const;

/**
 * Video chapter visualPrompt — intentionally unchanged by Phase 3F.
 * Kept here so tests can assert the chapter ceiling without drifting.
 */
export const VIDEO_CHAPTER_VISUAL_PROMPT_MAX_CHARS = 800 as const;
