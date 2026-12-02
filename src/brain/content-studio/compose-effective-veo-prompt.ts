/**
 * Image-to-video prompt for Gemini Omni.
 * The still owns identity. Motion stays the camera/action text.
 * Narration is appended once as spoken dialogue. Voice direction is
 * delivery only and must not be read aloud. Client-safe.
 */

export const VEO_I2V_CAMERA_LOCK =
  "Maintain the existing vertical framing. Do not introduce new text overlays or new objects.";

const INSTRUCTION_BLOB =
  /style direction\s*:|speak only\s*:|voice and delivery\s*:/i;

/** Line Omni should speak. Instruction blobs contribute only a quoted utterance. */
export function spokenLineForVideo(narration: string): string {
  const text = narration.trim();
  if (!text) return "";
  const quoted = [...text.matchAll(/[“"]([^“”"]+)[”"]/g)]
    .map((match) => match[1]?.trim() ?? "")
    .filter((line) => line.length > 0);
  if (INSTRUCTION_BLOB.test(text)) return quoted.at(-1) ?? "";
  return text;
}

function containsText(haystack: string, needle: string): boolean {
  return needle.length > 0 && haystack.includes(needle);
}

export function composeEffectiveVeoPrompt(input: {
  motionPrompt: string;
  /**
   * Accepted for call-site stability. Never appended — I2V must not
   * re-describe the still.
   */
  visualPrompt: string;
  /**
   * Accepted for call-site stability. Never appended — appearance
   * locks reintroduce likeness filters. The still owns identity.
   */
  characterContinuity?: string;
  /** Exact words to speak. Omitted when the motion text already contains them. */
  narration?: string;
  /** Performance notes. Never treated as the spoken line. */
  voiceDirection?: string;
}): string {
  const motion = input.motionPrompt.trim();
  const camera = motion
    ? `${motion} ${VEO_I2V_CAMERA_LOCK}`
    : VEO_I2V_CAMERA_LOCK;
  const line = spokenLineForVideo(input.narration ?? "");
  const delivery = (input.voiceDirection ?? "").trim();
  const parts = [camera];

  if (line && !containsText(camera, line)) {
    parts.push(
      [
        "SPOKEN DIALOGUE:",
        "The visible person says exactly this once, and no other words:",
        `"${line.replace(/["“”]/g, "")}"`,
        "Synchronize the mouth naturally with those words. The visible character is the only speaker.",
        "No greeting, no extra sentence, and no music.",
      ].join("\n")
    );
  }

  if (delivery && !containsText(camera, delivery)) {
    parts.push(
      [
        "VOICE AND DELIVERY:",
        "Perform this delivery. Do not speak these instructions aloud:",
        delivery,
      ].join("\n")
    );
  }

  const hasDialogue =
    Boolean(line) ||
    /spoken dialogue|says exactly|\bhe says\b|\bshe says\b/i.test(camera);
  if (!hasDialogue) {
    parts.push("No dialogue. No speech. No greeting. Ambient room sound only.");
  }

  return parts.join("\n\n");
}
