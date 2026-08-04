/**
 * One-off / operator check: labeled Scene 1 paste → field mapping.
 * Usage: npx tsx scripts/verify-scene1-labeled-load.ts [path]
 */
import { readFileSync } from "node:fs";

import {
  parseLabeledScenePrompt,
  pasteHasRecognizedSectionHeaders,
  validateLabeledScenePrompt,
} from "../src/brain/channels/youtube-short/parse-labeled-scene-prompt";
import {
  PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS,
  PRIMARY_CHARACTER_IDENTITY_MAX_CHARS,
  PRIMARY_CHARACTER_NAME_MAX_CHARS,
  SCENE_MOTION_PROMPT_MAX_CHARS,
  SCENE_NARRATION_MAX_CHARS,
  SCENE_ON_SCREEN_TEXT_MAX_CHARS,
  SCENE_PASTE_PROMPT_MAX_CHARS,
  SCENE_VISUAL_PROMPT_MAX_CHARS,
  SCENE_VOICE_DIRECTION_MAX_CHARS,
} from "../src/brain/channels/youtube-short/scene-field-limits";
import {
  primaryCharacterSchema,
  youtubeShortSceneIngestExtractSchema,
} from "../src/brain/channels/youtube-short/youtube-short-draft";

type Check = { name: string; ok: boolean; detail?: string };

function main(): number {
  const path =
    process.argv[2]?.trim() || "C:/Users/ofran/Desktop/New Scene 1 .txt";
  const prompt = readFileSync(path, "utf8");
  const parsed = parseLabeledScenePrompt(prompt);
  const validated = validateLabeledScenePrompt(prompt);
  const checks: Check[] = [];
  const pass = (name: string, ok: boolean, detail = "") => {
    checks.push({ name, ok, ...(detail ? { detail } : {}) });
  };

  pass("file readable", prompt.length > 0, `chars=${prompt.length}`);
  pass(
    "under paste ceiling",
    prompt.length <= SCENE_PASTE_PROMPT_MAX_CHARS,
    `${prompt.length}/${SCENE_PASTE_PROMPT_MAX_CHARS}`
  );
  pass("has labeled headers", pasteHasRecognizedSectionHeaders(prompt));
  pass(
    "validateLabeledScenePrompt.ok",
    validated.ok,
    validated.ok ? "" : validated.error.slice(0, 400)
  );

  if (!validated.ok) {
    printReport(path, prompt.length, checks, null);
    return 2;
  }

  const f = validated.fields;
  const c = validated.character;
  const expected = [
    "visualPrompt",
    "narration",
    "voiceDirection",
    "onScreenText",
    "assetType",
    "motionPrompt",
  ] as const;
  for (const id of expected) {
    pass(`recognized:${id}`, validated.recognizedSections.includes(id));
  }
  pass(
    "no unknown sections",
    validated.unknownSections.length === 0,
    JSON.stringify(validated.unknownSections)
  );

  pass("CHARACTER NAME", c?.name === "Nighttime Woman", JSON.stringify(c?.name));
  pass(
    "CHARACTER IDENTITY non-empty",
    Boolean(c?.identityPrompt?.trim()),
    `len=${(c?.identityPrompt ?? "").length}`
  );
  pass(
    "CHARACTER CONTINUITY non-empty",
    Boolean(c?.continuityPrompt?.trim()),
    `len=${(c?.continuityPrompt ?? "").length}`
  );
  pass(
    "name under cap",
    (c?.name ?? "").length <= PRIMARY_CHARACTER_NAME_MAX_CHARS
  );
  pass(
    "identity under cap",
    (c?.identityPrompt ?? "").length <= PRIMARY_CHARACTER_IDENTITY_MAX_CHARS,
    `${(c?.identityPrompt ?? "").length}/${PRIMARY_CHARACTER_IDENTITY_MAX_CHARS}`
  );
  pass(
    "continuity under cap",
    (c?.continuityPrompt ?? "").length <= PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS,
    `${(c?.continuityPrompt ?? "").length}/${PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS}`
  );

  pass(
    "visual non-empty",
    f.visualPrompt.trim().length > 0,
    `len=${f.visualPrompt.length}`
  );
  pass(
    "visual under cap",
    f.visualPrompt.length <= SCENE_VISUAL_PROMPT_MAX_CHARS,
    `${f.visualPrompt.length}/${SCENE_VISUAL_PROMPT_MAX_CHARS}`
  );
  pass(
    "visual not contaminated by NARRATION/VOICE headers",
    !/^NARRATION$/m.test(f.visualPrompt) &&
      !f.visualPrompt.includes("VOICE DIRECTION")
  );
  pass(
    "visual looks like plate",
    /photorealistic|9:16|bedroom/i.test(f.visualPrompt)
  );

  pass(
    "narration spoken-only",
    !/VOICE DIRECTION|confident, curious energy/i.test(f.narration),
    f.narration.slice(0, 140)
  );
  pass(
    "narration expected hook",
    /magnesium suddenly everywhere at bedtime/i.test(f.narration)
  );
  pass(
    "narration under cap",
    f.narration.length <= SCENE_NARRATION_MAX_CHARS,
    `${f.narration.length}/${SCENE_NARRATION_MAX_CHARS}`
  );

  pass(
    "voiceDirection present",
    Boolean(f.voiceDirection?.trim()),
    `len=${(f.voiceDirection ?? "").length}`
  );
  pass(
    "voiceDirection under cap",
    (f.voiceDirection ?? "").length <= SCENE_VOICE_DIRECTION_MAX_CHARS,
    `${(f.voiceDirection ?? "").length}/${SCENE_VOICE_DIRECTION_MAX_CHARS}`
  );
  pass(
    "voiceDirection performance notes",
    /confident, curious energy|wellness presenter/i.test(
      f.voiceDirection ?? ""
    )
  );

  pass("OST multiline", f.onScreenText.includes("\n"), JSON.stringify(f.onScreenText));
  pass(
    "OST has disclaimer",
    /entertainment and educational purposes only/i.test(f.onScreenText)
  );
  pass(
    "OST under cap",
    f.onScreenText.length <= SCENE_ON_SCREEN_TEXT_MAX_CHARS,
    `${f.onScreenText.length}/${SCENE_ON_SCREEN_TEXT_MAX_CHARS}`
  );

  pass("assetType=video", f.assetType === "video");
  pass(
    "motion required for video",
    Boolean(f.motionPrompt?.trim()),
    `len=${(f.motionPrompt ?? "").length}`
  );
  pass(
    "motion under cap",
    (f.motionPrompt ?? "").length <= SCENE_MOTION_PROMPT_MAX_CHARS,
    `${(f.motionPrompt ?? "").length}/${SCENE_MOTION_PROMPT_MAX_CHARS}`
  );
  pass(
    "motion bedtime transition",
    /places it upright on the nightstand|lowers herself onto the bed/i.test(
      f.motionPrompt ?? ""
    )
  );
  pass(
    "motion not swallowed into visual",
    !/TARGET MOTION WINDOW/i.test(f.visualPrompt)
  );

  const extract = youtubeShortSceneIngestExtractSchema.safeParse({
    visualPrompt: f.visualPrompt,
    narration: f.narration,
    voiceDirection: f.voiceDirection,
    onScreenText: f.onScreenText,
    assetType: f.assetType,
    motionPrompt: f.motionPrompt,
    extractionMode: "deterministic",
  });
  pass(
    "ingest extract schema",
    extract.success,
    extract.success ? "" : JSON.stringify(extract.error.issues[0])
  );

  const characterDraft = primaryCharacterSchema.safeParse({
    id: "chr_nighttime_woman",
    name: c?.name ?? "",
    identityPrompt: c?.identityPrompt ?? "",
    continuityPrompt: c?.continuityPrompt ?? "",
    status: "draft",
  });
  pass(
    "primaryCharacter schema",
    characterDraft.success,
    characterDraft.success ? "" : JSON.stringify(characterDraft.error.issues[0])
  );

  pass(
    "parsed.voiceDirection equals validated",
    (parsed.voiceDirection ?? "").trim() === (f.voiceDirection ?? "").trim()
  );

  printReport(path, prompt.length, checks, {
    characterName: (c?.name ?? "").length,
    identity: (c?.identityPrompt ?? "").length,
    continuity: (c?.continuityPrompt ?? "").length,
    visual: f.visualPrompt.length,
    narration: f.narration.length,
    voiceDirection: (f.voiceDirection ?? "").length,
    ost: f.onScreenText.length,
    motion: (f.motionPrompt ?? "").length,
    recognized: validated.recognizedSections,
  });

  return checks.some((ch) => !ch.ok) ? 2 : 0;
}

function printReport(
  path: string,
  pasteChars: number,
  checks: Check[],
  lengths: Record<string, unknown> | null
): void {
  const failed = checks.filter((ch) => !ch.ok);
  console.log("=== SCENE 1 LOAD CHECK ===");
  console.log("file:", path);
  console.log("result:", failed.length ? "FAIL" : "PASS");
  console.log("pasteChars:", pasteChars);
  if (lengths) console.log("lengths:", lengths);
  console.log("--- checks ---");
  for (const ch of checks) {
    const line = `${ch.ok ? "PASS" : "FAIL"} | ${ch.name}${
      ch.detail ? ` | ${ch.detail}` : ""
    }`;
    console.log(line);
  }
  if (failed.length) {
    console.log("--- failed ---");
    for (const ch of failed) console.log(`FAIL | ${ch.name} | ${ch.detail ?? ""}`);
  }
}

process.exitCode = main();
