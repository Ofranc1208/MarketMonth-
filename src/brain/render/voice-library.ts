/**
 * Curated Gemini prebuilt narrators.
 * Gender and descriptions come from the Voice Library
 * (GET /v1beta/voices), not from the name.
 * https://ai.google.dev/gemini-api/docs/speech-generation
 */
export type NarratorGender = "male" | "female";

export type NarratorVoice = {
  /** Exact Gemini prebuilt voice name. */
  id: string;
  gender: NarratorGender;
  /** Short label shown under the name. */
  label: string;
  description: string;
};

export const DEFAULT_NARRATOR_VOICE = "Achird";

export const NARRATOR_VOICES: readonly NarratorVoice[] = [
  {
    id: "Achird",
    gender: "male",
    label: "Friendly",
    description:
      "Friendly, approachable, and warm voice with a lower-middle pitch.",
  },
  {
    id: "Charon",
    gender: "male",
    label: "Informative",
    description: "Informative and steady voice with a low pitch.",
  },
  {
    id: "Puck",
    gender: "male",
    label: "Upbeat",
    description: "Upbeat, energetic, and cheerful voice.",
  },
  {
    id: "Orus",
    gender: "male",
    label: "Firm",
    description: "Firm, serious voice with a lower-middle pitch.",
  },
  {
    id: "Aoede",
    gender: "female",
    label: "Breezy",
    description: "Breezy, light, and relaxed voice with a medium pitch.",
  },
  {
    id: "Zephyr",
    gender: "female",
    label: "Bright",
    description: "Bright, positive voice with a higher pitch.",
  },
  {
    id: "Sulafat",
    gender: "female",
    label: "Warm",
    description: "Warm, inviting voice with a medium pitch.",
  },
  {
    id: "Despina",
    gender: "female",
    label: "Smooth",
    description: "Smooth, mellow voice with a medium pitch.",
  },
] as const;

const BY_ID = new Map(
  NARRATOR_VOICES.map((voice) => [voice.id.toLowerCase(), voice])
);

export function narratorById(id: string | null | undefined): NarratorVoice | undefined {
  const key = id?.trim().toLowerCase() ?? "";
  if (!key) return undefined;
  return BY_ID.get(key);
}

export function voicesForGender(gender: NarratorGender): NarratorVoice[] {
  return NARRATOR_VOICES.filter((voice) => voice.gender === gender);
}

/** Scene override, then project default, then Achird. Unknown names are ignored. */
export function resolveNarratorId(input: {
  scene?: string | null;
  project?: string | null;
}): string {
  return (
    narratorById(input.scene)?.id ??
    narratorById(input.project)?.id ??
    DEFAULT_NARRATOR_VOICE
  );
}

/** Static sample served from /public. Lowercase file name. */
export function narratorSampleUrl(id: string): string {
  return `/voice-samples/${id.trim().toLowerCase()}.mp3`;
}
