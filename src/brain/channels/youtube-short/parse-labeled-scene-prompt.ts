/**
 * Deterministic labeled-header parser for Short Paste Prompt.
 * Pure: no LLM, no I/O. Labeled briefs never fall through silently.
 */

import {
  PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS,
  PRIMARY_CHARACTER_IDENTITY_MAX_CHARS,
  PRIMARY_CHARACTER_NAME_MAX_CHARS,
  SCENE_MOTION_PROMPT_MAX_CHARS,
  SCENE_NARRATION_MAX_CHARS,
  SCENE_ON_SCREEN_TEXT_MAX_CHARS,
  SCENE_VISUAL_PROMPT_MAX_CHARS,
  SCENE_VOICE_DIRECTION_MAX_CHARS,
} from "./scene-field-limits";
import type { YouTubeShortSceneAssetType } from "./youtube-short-draft";

export type LabeledSceneSectionId =
  | "visualPrompt"
  | "narration"
  | "voiceDirection"
  | "onScreenText"
  | "assetType"
  | "motionPrompt";

/** Package-level character side-channel — never a scene field id. */
export type LabeledCharacterSectionId =
  | "characterIdentity"
  | "characterContinuity"
  | "characterName";

export type LabeledCharacterExtract = {
  name?: string;
  identityPrompt?: string;
  continuityPrompt?: string;
};

export type ParseLabeledScenePromptResult = {
  visualPrompt?: string;
  narration?: string;
  voiceDirection?: string;
  onScreenText?: string;
  assetType?: YouTubeShortSceneAssetType;
  /** Set when ASSET TYPE body is present but not image|video. */
  invalidAssetTypeRaw?: string;
  motionPrompt?: string;
  /** Present only when a CHARACTER* section had a non-empty body. */
  character?: LabeledCharacterExtract;
  recognizedSections: LabeledSceneSectionId[];
  unknownSections: string[];
};

export type ValidateLabeledScenePromptResult =
  | {
      ok: true;
      fields: {
        visualPrompt: string;
        narration: string;
        voiceDirection?: string;
        onScreenText: string;
        assetType: YouTubeShortSceneAssetType;
        motionPrompt?: string;
      };
      /** Package-level; absent means preserve existing Character Profile. */
      character?: LabeledCharacterExtract;
      recognizedSections: LabeledSceneSectionId[];
      unknownSections: string[];
    }
  | { ok: false; error: string };

/** Long continuity without a usable VISUAL PROMPT section → boundary diagnostic. */
const CONTINUITY_SWALLOW_MIN_CHARS = 1_500 as const;

/** True when paste contains at least one recognized field heading (not SCENE N alone). */
export function pasteHasRecognizedSectionHeaders(prompt: string): boolean {
  for (const line of normalizeNewlines(prompt).split("\n")) {
    if (matchFieldHeader(line)) return true;
  }
  return false;
}

/**
 * Split a labeled master brief into section bodies.
 * SCENE N is a document label only — its body is ignored.
 * CHARACTER* sections are a package-level side-channel (never scene fields).
 * Unknown labeled sections (e.g. OVERLAY DESIGN NOTES) are reported, never merged.
 */
export function parseLabeledScenePrompt(
  prompt: string
): ParseLabeledScenePromptResult {
  const lines = normalizeNewlines(prompt).split("\n");

  const bodies: Partial<Record<LabeledSceneSectionId, string[]>> = {};
  const characterBodies: Partial<
    Record<LabeledCharacterSectionId, string[]>
  > = {};
  const recognized = new Set<LabeledSceneSectionId>();
  const unknownSections: string[] = [];

  type Active =
    | { kind: "field"; id: LabeledSceneSectionId }
    | { kind: "character"; id: LabeledCharacterSectionId }
    | { kind: "unknown"; label: string }
    | { kind: "ignore" }
    | null;

  let active: Active = null;

  for (const line of lines) {
    if (isSceneDocumentLabel(line)) {
      active = { kind: "ignore" };
      continue;
    }

    const fieldId = matchFieldHeader(line);
    if (fieldId) {
      active = { kind: "field", id: fieldId };
      recognized.add(fieldId);
      if (!bodies[fieldId]) bodies[fieldId] = [];
      continue;
    }

    // CHARACTER* headers are Short-level only. Never interrupt an active scene
    // field — otherwise MOTION/VISUAL subheads like "CHARACTER CONTINUITY:" steal
    // the remainder of that field into the Character Profile.
    const characterId = matchCharacterHeader(line);
    if (characterId && active?.kind !== "field") {
      active = { kind: "character", id: characterId };
      if (!characterBodies[characterId]) characterBodies[characterId] = [];
      continue;
    }

    const unknown = matchUnknownSectionHeader(line);
    if (unknown) {
      active = { kind: "unknown", label: unknown };
      if (!unknownSections.includes(unknown)) unknownSections.push(unknown);
      continue;
    }

    if (active?.kind === "field") {
      bodies[active.id]!.push(line);
    } else if (active?.kind === "character") {
      characterBodies[active.id]!.push(line);
    }
    // unknown / ignore / null: do not append into supported fields
  }

  const visualPrompt = finalizeBody(bodies.visualPrompt);
  const narration = finalizeBody(bodies.narration);
  const voiceDirection = finalizeBody(bodies.voiceDirection);
  const onScreenText = finalizeBody(bodies.onScreenText);
  const motionPrompt = finalizeBody(bodies.motionPrompt);
  const assetRaw = finalizeBody(bodies.assetType);

  let assetType: YouTubeShortSceneAssetType | undefined;
  let invalidAssetTypeRaw: string | undefined;
  if (assetRaw !== undefined) {
    const normalized = assetRaw.trim().toLowerCase();
    if (normalized === "image" || normalized === "video") {
      assetType = normalized;
    } else {
      invalidAssetTypeRaw = assetRaw;
    }
  }

  const character = finalizeCharacter(characterBodies);

  return {
    ...(visualPrompt !== undefined ? { visualPrompt } : {}),
    ...(narration !== undefined ? { narration } : {}),
    ...(voiceDirection !== undefined ? { voiceDirection } : {}),
    ...(onScreenText !== undefined ? { onScreenText } : {}),
    ...(assetType !== undefined ? { assetType } : {}),
    ...(invalidAssetTypeRaw !== undefined ? { invalidAssetTypeRaw } : {}),
    ...(motionPrompt !== undefined ? { motionPrompt } : {}),
    ...(character ? { character } : {}),
    recognizedSections: [...recognized],
    unknownSections,
  };
}

/**
 * Validate a labeled parse for Manual draft application.
 * Fail closed when required labeled sections are missing/empty.
 * CHARACTER is optional and never required for scene validation.
 */
export function validateLabeledScenePrompt(
  prompt: string
): ValidateLabeledScenePromptResult {
  const parsed = parseLabeledScenePrompt(prompt);
  const { recognizedSections, unknownSections, character } = parsed;

  if (recognizedSections.length === 0) {
    return { ok: false, error: "No recognized labeled sections found" };
  }

  if (parsed.invalidAssetTypeRaw !== undefined) {
    return {
      ok: false,
      error: `ASSET TYPE must be "image" or "video" (got ${JSON.stringify(
        parsed.invalidAssetTypeRaw.trim().slice(0, 40)
      )})`,
    };
  }

  const visualPrompt = parsed.visualPrompt?.trim() ?? "";
  const narration = parsed.narration?.trim() ?? "";
  const voiceDirection = parsed.voiceDirection?.trim() ?? "";
  const onScreenText = parsed.onScreenText ?? "";
  const assetType = parsed.assetType;
  const continuityPrompt = character?.continuityPrompt?.trim() ?? "";
  const lengths = formatParsedLengths(parsed);

  // Boundary diagnostic before generic VISUAL required — uses canonical
  // LabeledSceneSectionId "visualPrompt" only.
  if (
    continuityPrompt.length >= CONTINUITY_SWALLOW_MIN_CHARS &&
    (!recognizedSections.includes("visualPrompt") ||
      visualPrompt.length === 0)
  ) {
    return {
      ok: false,
      error: [
        `Character Continuity contains ${continuityPrompt.length.toLocaleString()} characters, but no usable Visual Prompt section was found.`,
        "",
        "Check that VISUAL PROMPT and MOTION PROMPT appear on separate heading lines after CHARACTER CONTINUITY.",
        "",
        "Parsed lengths:",
        lengths,
      ].join("\n"),
    };
  }

  if (!visualPrompt) {
    return {
      ok: false,
      error: "VISUAL PROMPT is required and must be non-empty",
    };
  }
  if (!narration) {
    return { ok: false, error: "NARRATION is required and must be non-empty" };
  }
  // onScreenText is optional — empty means no burned-in titles.
  if (!assetType) {
    return {
      ok: false,
      error: 'ASSET TYPE is required and must be "image" or "video"',
    };
  }

  if (visualPrompt.length > SCENE_VISUAL_PROMPT_MAX_CHARS) {
    return {
      ok: false,
      error: withParsedLengths(
        `VISUAL PROMPT exceeds ${SCENE_VISUAL_PROMPT_MAX_CHARS} characters`,
        lengths
      ),
    };
  }
  if (narration.length > SCENE_NARRATION_MAX_CHARS) {
    return {
      ok: false,
      error: withParsedLengths(
        `NARRATION exceeds ${SCENE_NARRATION_MAX_CHARS} characters`,
        lengths
      ),
    };
  }
  if (voiceDirection.length > SCENE_VOICE_DIRECTION_MAX_CHARS) {
    return {
      ok: false,
      error: withParsedLengths(
        `VOICE DIRECTION exceeds ${SCENE_VOICE_DIRECTION_MAX_CHARS} characters`,
        lengths
      ),
    };
  }
  if (onScreenText.length > SCENE_ON_SCREEN_TEXT_MAX_CHARS) {
    return {
      ok: false,
      error: withParsedLengths(
        `ON-SCREEN TEXT exceeds ${SCENE_ON_SCREEN_TEXT_MAX_CHARS} characters`,
        lengths
      ),
    };
  }

  if (character?.name && character.name.length > PRIMARY_CHARACTER_NAME_MAX_CHARS) {
    return {
      ok: false,
      error: withParsedLengths(
        `CHARACTER NAME exceeds ${PRIMARY_CHARACTER_NAME_MAX_CHARS} characters`,
        lengths
      ),
    };
  }
  if (
    character?.identityPrompt &&
    character.identityPrompt.length > PRIMARY_CHARACTER_IDENTITY_MAX_CHARS
  ) {
    return {
      ok: false,
      error: withParsedLengths(
        `CHARACTER exceeds ${PRIMARY_CHARACTER_IDENTITY_MAX_CHARS} characters`,
        lengths
      ),
    };
  }
  if (continuityPrompt.length > PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS) {
    return {
      ok: false,
      error: withParsedLengths(
        `CHARACTER CONTINUITY exceeds ${PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS} characters`,
        lengths
      ),
    };
  }

  const motionRaw = parsed.motionPrompt;
  if (assetType === "video") {
    const motion = motionRaw?.trim() ?? "";
    if (!motion) {
      return {
        ok: false,
        error:
          "MOTION PROMPT is required when ASSET TYPE is video — describe shot action only",
      };
    }
    if (motion.length > SCENE_MOTION_PROMPT_MAX_CHARS) {
      return {
        ok: false,
        error: withParsedLengths(
          `MOTION PROMPT exceeds ${SCENE_MOTION_PROMPT_MAX_CHARS} characters`,
          lengths
        ),
      };
    }
    return {
      ok: true,
      fields: {
        visualPrompt,
        narration,
        ...(voiceDirection ? { voiceDirection } : {}),
        onScreenText,
        assetType,
        motionPrompt: motion,
      },
      ...(character ? { character } : {}),
      recognizedSections,
      unknownSections,
    };
  }

  if (
    motionRaw !== undefined &&
    motionRaw.length > SCENE_MOTION_PROMPT_MAX_CHARS
  ) {
    return {
      ok: false,
      error: withParsedLengths(
        `MOTION PROMPT exceeds ${SCENE_MOTION_PROMPT_MAX_CHARS} characters`,
        lengths
      ),
    };
  }

  return {
    ok: true,
    fields: {
      visualPrompt,
      narration,
      ...(voiceDirection ? { voiceDirection } : {}),
      onScreenText,
      assetType,
      ...(motionRaw?.trim() ? { motionPrompt: motionRaw.trim() } : {}),
    },
    ...(character ? { character } : {}),
    recognizedSections,
    unknownSections,
  };
}

function formatParsedLengths(parsed: ParseLabeledScenePromptResult): string {
  const lines = [
    `characterIdentity=${(parsed.character?.identityPrompt ?? "").length.toLocaleString()}`,
    `characterContinuity=${(parsed.character?.continuityPrompt ?? "").length.toLocaleString()}`,
    `visualPrompt=${(parsed.visualPrompt ?? "").trim().length.toLocaleString()}`,
    `narration=${(parsed.narration ?? "").trim().length.toLocaleString()}`,
    `voiceDirection=${(parsed.voiceDirection ?? "").trim().length.toLocaleString()}`,
    `onScreenText=${(parsed.onScreenText ?? "").length.toLocaleString()}`,
    `motionPrompt=${(parsed.motionPrompt ?? "").trim().length.toLocaleString()}`,
  ];
  return lines.join("\n");
}

function withParsedLengths(headline: string, lengths: string): string {
  return `${headline}\n\nParsed lengths:\n${lengths}`;
}

function finalizeCharacter(
  bodies: Partial<Record<LabeledCharacterSectionId, string[]>>
): LabeledCharacterExtract | undefined {
  const identityPrompt = finalizeBody(bodies.characterIdentity);
  const continuityPrompt = finalizeBody(bodies.characterContinuity);
  const name = finalizeBody(bodies.characterName);

  const out: LabeledCharacterExtract = {};
  if (name?.trim()) out.name = name.trim();
  if (identityPrompt?.trim()) out.identityPrompt = identityPrompt.trim();
  if (continuityPrompt?.trim()) {
    out.continuityPrompt = continuityPrompt.trim();
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function trimOuter(text: string): string {
  return text.replace(/^\s+/, "").replace(/\s+$/, "");
}

function finalizeBody(lines: string[] | undefined): string | undefined {
  if (!lines) return undefined;
  return trimOuter(lines.join("\n"));
}

function headerCore(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(.+?)\s*:?\s*$/);
  if (!m?.[1]) return null;
  return m[1].replace(/\s+/g, " ").trim().toUpperCase();
}

function isSceneDocumentLabel(line: string): boolean {
  const core = headerCore(line);
  if (!core) return false;
  return /^SCENE\s+\d+$/.test(core);
}

function matchFieldHeader(line: string): LabeledSceneSectionId | null {
  const core = headerCore(line);
  if (!core) return null;

  if (core === "VISUAL PROMPT") return "visualPrompt";
  if (core === "NARRATION") return "narration";
  if (
    core === "VOICE DIRECTION" ||
    core === "VOICEOVER DIRECTION" ||
    core === "PERFORMANCE DIRECTION"
  ) {
    return "voiceDirection";
  }
  if (core === "ON-SCREEN TEXT" || core === "ON SCREEN TEXT") {
    return "onScreenText";
  }
  if (core === "ASSET TYPE") return "assetType";
  if (
    core === "MOTION PROMPT" ||
    core === "VIDEO PROMPT" ||
    core === "MOTION INSTRUCTIONS"
  ) {
    return "motionPrompt";
  }
  return null;
}

/**
 * Exact CHARACTER headers only — never substring match (protects
 * in-VISUAL "Recurring character:" blocks in fixtures).
 */
function matchCharacterHeader(line: string): LabeledCharacterSectionId | null {
  const core = headerCore(line);
  if (!core) return null;
  if (
    core === "CHARACTER" ||
    core === "CHARACTER PROMPT" ||
    core === "CHARACTER IDENTITY"
  ) {
    return "characterIdentity";
  }
  if (
    core === "CHARACTER CONTINUITY" ||
    core === "CHARACTER CONTINUITY PROMPT"
  ) {
    return "characterContinuity";
  }
  if (core === "CHARACTER NAME") return "characterName";
  return null;
}

/** Explicit unsupported labeled sections — never contaminate supported fields. */
function matchUnknownSectionHeader(line: string): string | null {
  const core = headerCore(line);
  if (!core) return null;
  if (core === "OVERLAY DESIGN NOTES") return "OVERLAY DESIGN NOTES";
  return null;
}
