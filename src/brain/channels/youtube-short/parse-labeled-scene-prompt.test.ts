import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
  PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS,
  SCENE_MOTION_PROMPT_MAX_CHARS,
  SCENE_PASTE_PROMPT_MAX_CHARS,
  SCENE_VISUAL_PROMPT_MAX_CHARS,
} from "./scene-field-limits";
import {
  parseLabeledScenePrompt,
  pasteHasRecognizedSectionHeaders,
  validateLabeledScenePrompt,
} from "./parse-labeled-scene-prompt";

const FIXTURE = readFileSync(
  path.join(process.cwd(), "data/fixtures/scene1-master-prompt-labeled.txt"),
  "utf8"
);

const OST = `Why is
magnesium
attracting attention?

Especially before bed.

For entertainment and educational purposes only.`;

function labeledBrief(overrides?: {
  ost?: string | null;
  asset?: string;
  motion?: string | null;
  overlay?: boolean;
  crlf?: boolean;
}): string {
  const omitOst = overrides?.ost === null;
  const ost = omitOst ? "" : (overrides?.ost ?? OST);
  const asset = overrides?.asset ?? "video";
  const motion =
    overrides?.motion === null
      ? null
      : (overrides?.motion ??
        "She opens the bottle, lifts the glass, drinks, and settles.");
  let text = `SCENE 1

VISUAL PROMPT

Premium photorealistic vertical 9:16 bedroom still. Woman studies amber bottle.

NARRATION

Why is magnesium attracting so much attention as part of a bedtime routine?
`;
  if (!omitOst) {
    text += `
ON-SCREEN TEXT

${ost}
`;
  }
  text += `
ASSET TYPE

${asset}
`;
  if (motion !== null) {
    text += `
MOTION PROMPT

${motion}
`;
  }
  if (overrides?.overlay) {
    text += `
OVERLAY DESIGN NOTES

Use bold title and soft support. Do not put this in visualPrompt.
`;
  }
  return overrides?.crlf ? text.replace(/\n/g, "\r\n") : text;
}

describe("parseLabeledScenePrompt (deterministic)", () => {
  it("parses all five canonical sections from the Scene 1 fixture", () => {
    const validated = validateLabeledScenePrompt(FIXTURE);
    assert.equal(validated.ok, true);
    if (!validated.ok) throw new Error("expected fixture to validate");
    const { fields } = validated;
    assert.ok(fields.visualPrompt.length > 100);
    assert.ok(fields.visualPrompt.length <= SCENE_VISUAL_PROMPT_MAX_CHARS);
    assert.match(fields.visualPrompt, /photorealistic|bedroom|supplement/i);
    assert.doesNotMatch(fields.visualPrompt, /^NARRATION$/m);
    assert.doesNotMatch(fields.visualPrompt, /^ON-SCREEN TEXT$/m);
    assert.doesNotMatch(fields.visualPrompt, /^ASSET TYPE$/m);
    assert.doesNotMatch(fields.visualPrompt, /^MOTION PROMPT$/m);
    assert.equal(
      fields.narration,
      "Why is magnesium attracting so much attention as part of a bedtime routine? Many people are curious about its role in winding down before sleep."
    );
    assert.ok(fields.narration.length <= 1200);
    assert.equal(fields.onScreenText, OST);
    assert.ok(fields.onScreenText.includes("\n\n"));
    assert.equal(fields.assetType, "video");
    assert.ok(fields.motionPrompt && fields.motionPrompt.length > 40);
    assert.ok(fields.motionPrompt!.length <= SCENE_MOTION_PROMPT_MAX_CHARS);
    assert.match(fields.motionPrompt!, /opens the bottle|locked vertical/i);
  });

  it("maps VOICE DIRECTION separately and keeps narration spoken-only", () => {
    const text = `VISUAL PROMPT

Still plate.

NARRATION

Why is magnesium suddenly everywhere at bedtime?

VOICE DIRECTION

Deliver with confident, curious energy. Emphasize “magnesium” and “bedtime.”

ON-SCREEN TEXT

${OST}

ASSET TYPE

video

MOTION PROMPT

She opens the bottle and drinks.
`;
    const v = validateLabeledScenePrompt(text);
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.equal(
      v.fields.narration,
      "Why is magnesium suddenly everywhere at bedtime?"
    );
    assert.doesNotMatch(v.fields.narration, /VOICE DIRECTION|confident/i);
    assert.match(v.fields.voiceDirection ?? "", /confident, curious energy/i);
    assert.ok(v.recognizedSections.includes("voiceDirection"));
  });

  it("preserves onScreenText line breaks and blank blocks", () => {
    const parsed = parseLabeledScenePrompt(labeledBrief());
    assert.equal(parsed.onScreenText, OST);
  });

  it("parses CRLF and LF", () => {
    const lf = validateLabeledScenePrompt(labeledBrief({ crlf: false }));
    const crlf = validateLabeledScenePrompt(labeledBrief({ crlf: true }));
    assert.equal(lf.ok, true);
    assert.equal(crlf.ok, true);
    if (!lf.ok || !crlf.ok) return;
    assert.equal(lf.fields.onScreenText, crlf.fields.onScreenText);
    assert.equal(lf.fields.assetType, "video");
  });

  it("accepts optional heading colons and ON SCREEN TEXT alias", () => {
    const text = `VISUAL PROMPT:
Still plate.

NARRATION:
Spoken line.

ON SCREEN TEXT:
Why is
magnesium

ASSET TYPE:
video

VIDEO PROMPT:
She lifts the glass and drinks.
`;
    const v = validateLabeledScenePrompt(text);
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.equal(v.fields.assetType, "video");
    assert.match(v.fields.motionPrompt!, /lifts the glass/);
    assert.equal(v.fields.onScreenText, "Why is\nmagnesium");
  });

  it("accepts MOTION INSTRUCTIONS alias → motionPrompt", () => {
    const v = validateLabeledScenePrompt(
      labeledBrief({ motion: null }) +
        `\nMOTION INSTRUCTIONS\n\nOrbit slowly around the bottle.\n`
    );
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.match(v.fields.motionPrompt!, /Orbit slowly/);
  });

  it("keeps explicit ASSET TYPE video authoritative", () => {
    const v = validateLabeledScenePrompt(labeledBrief({ asset: "Video" }));
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.equal(v.fields.assetType, "video");
  });

  it("fails on invalid explicit assetType", () => {
    const v = validateLabeledScenePrompt(labeledBrief({ asset: "reel" }));
    assert.equal(v.ok, false);
    if (v.ok) return;
    assert.match(v.error, /image|video/i);
  });

  it("allows empty ON-SCREEN TEXT (no burned-in titles)", () => {
    const v = validateLabeledScenePrompt(labeledBrief({ ost: "   " }));
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.equal(v.fields.onScreenText.trim(), "");
  });

  it("allows paste without ON-SCREEN TEXT section", () => {
    const v = validateLabeledScenePrompt(labeledBrief({ ost: null }));
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.equal(v.fields.onScreenText.trim(), "");
  });

  it("fails video without motionPrompt", () => {
    const v = validateLabeledScenePrompt(labeledBrief({ motion: null }));
    assert.equal(v.ok, false);
    if (v.ok) return;
    assert.match(v.error, /MOTION PROMPT/i);
  });

  it("allows image asset type without motionPrompt", () => {
    const v = validateLabeledScenePrompt(
      labeledBrief({ asset: "image", motion: null })
    );
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.equal(v.fields.assetType, "image");
    assert.equal(v.fields.motionPrompt, undefined);
  });

  it("does not contaminate fields with OVERLAY DESIGN NOTES", () => {
    const parsed = parseLabeledScenePrompt(labeledBrief({ overlay: true }));
    assert.ok(parsed.unknownSections.includes("OVERLAY DESIGN NOTES"));
    assert.doesNotMatch(parsed.visualPrompt ?? "", /bold title/i);
    assert.doesNotMatch(parsed.onScreenText ?? "", /bold title/i);
    assert.doesNotMatch(parsed.motionPrompt ?? "", /bold title/i);
    const v = validateLabeledScenePrompt(labeledBrief({ overlay: true }));
    assert.equal(v.ok, true);
  });

  it("CHARACTER section populates package character without contaminating visualPrompt", () => {
    const text = `SCENE 1

CHARACTER NAME
Nighttime Woman

CHARACTER
A woman with warm medium-brown skin and a messy high bun.

CHARACTER CONTINUITY
Preserve the same face and necklace.

VISUAL PROMPT
Premium bedroom still of the subject.

NARRATION
Spoken line.

ON-SCREEN TEXT
Title line

ASSET TYPE
image
`;
    const parsed = parseLabeledScenePrompt(text);
    assert.equal(parsed.character?.name, "Nighttime Woman");
    assert.match(parsed.character?.identityPrompt ?? "", /messy high bun/);
    assert.match(parsed.character?.continuityPrompt ?? "", /necklace/);
    assert.doesNotMatch(parsed.visualPrompt ?? "", /CHARACTER/);
    assert.doesNotMatch(parsed.visualPrompt ?? "", /messy high bun/);
    assert.match(parsed.visualPrompt ?? "", /Premium bedroom/);
    const v = validateLabeledScenePrompt(text);
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.ok(v.character);
    assert.equal(v.character?.name, "Nighttime Woman");
  });

  it("absent CHARACTER does not invent character fields", () => {
    const v = validateLabeledScenePrompt(labeledBrief());
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.equal(v.character, undefined);
  });

  it("CHARACTER IDENTITY and CHARACTER CONTINUITY PROMPT aliases route correctly", () => {
    const text = `SCENE 1

CHARACTER IDENTITY
Warm medium-brown skin and a messy high bun.

CHARACTER CONTINUITY PROMPT
Preserve the same face and necklace across scenes.

VISUAL PROMPT
Premium bedroom still.

NARRATION
Spoken line.

ON-SCREEN TEXT
Title

ASSET TYPE
image
`;
    const parsed = parseLabeledScenePrompt(text);
    assert.match(parsed.character?.identityPrompt ?? "", /messy high bun/);
    assert.match(parsed.character?.continuityPrompt ?? "", /necklace/);
    assert.ok(parsed.recognizedSections.includes("visualPrompt"));
    const v = validateLabeledScenePrompt(text);
    assert.equal(v.ok, true, v.ok ? "" : v.error);
  });

  it("bare CONTINUITY PROMPT inside VISUAL does not start character continuity", () => {
    const text = `VISUAL PROMPT

Continuity prompt:
Keep framing calm.

NARRATION
Spoken.

ON-SCREEN TEXT
Title

ASSET TYPE
image
`;
    const parsed = parseLabeledScenePrompt(text);
    assert.equal(parsed.character, undefined);
    assert.match(parsed.visualPrompt ?? "", /Continuity prompt/);
  });

  it("CHARACTER CONTINUITY subhead inside MOTION stays in motionPrompt", () => {
    const text = `CHARACTER
Identity for Nighttime Woman.

CHARACTER CONTINUITY
Preserve the same face and necklace.

VISUAL PROMPT
Premium bedroom still.

NARRATION
Spoken line.

ON-SCREEN TEXT
Title

ASSET TYPE
video

MOTION PROMPT
Use the approved still as the opening frame.

CHARACTER CONTINUITY:
Preserve the recurring character exactly during movement.
OBJECT AND ENVIRONMENT CONTINUITY:
Preserve bottle and glass.
OUTPUT:
Create one clean motion clip only.
`;
    const parsed = parseLabeledScenePrompt(text);
    assert.match(parsed.character?.continuityPrompt ?? "", /same face and necklace/);
    assert.doesNotMatch(
      parsed.character?.continuityPrompt ?? "",
      /OBJECT AND ENVIRONMENT CONTINUITY/
    );
    assert.doesNotMatch(parsed.character?.continuityPrompt ?? "", /OUTPUT:/);
    assert.match(parsed.motionPrompt ?? "", /CHARACTER CONTINUITY:/);
    assert.match(parsed.motionPrompt ?? "", /OBJECT AND ENVIRONMENT CONTINUITY/);
    assert.match(parsed.motionPrompt ?? "", /OUTPUT:/);
    const v = validateLabeledScenePrompt(text);
    assert.equal(v.ok, true, v.ok ? "" : v.error);
  });

  it("continuity at 3999 with normal visual passes; 4001 fails with parsed lengths", () => {
    const okCont = "C".repeat(PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS - 1);
    const overCont = "C".repeat(PRIMARY_CHARACTER_CONTINUITY_MAX_CHARS + 1);
    const ok = validateLabeledScenePrompt(`CHARACTER CONTINUITY
${okCont}

VISUAL PROMPT
Premium bedroom still of the subject.

NARRATION
Spoken line.

ON-SCREEN TEXT
Title

ASSET TYPE
image
`);
    assert.equal(ok.ok, true, ok.ok ? "" : ok.error);

    const over = validateLabeledScenePrompt(`CHARACTER CONTINUITY
${overCont}

VISUAL PROMPT
Premium bedroom still of the subject.

NARRATION
Spoken line.

ON-SCREEN TEXT
Title

ASSET TYPE
image
`);
    assert.equal(over.ok, false);
    if (over.ok) return;
    assert.match(over.error, /CHARACTER CONTINUITY exceeds 4,?000 characters/);
    assert.match(over.error, /Parsed lengths:/);
    assert.match(over.error, /characterContinuity=/);
    assert.match(over.error, /visualPrompt=/);
  });

  it("long continuity without visualPrompt section yields swallow diagnostic before generic VISUAL required", () => {
    const continuity = "Preserve face. ".repeat(120); // > 1500
    assert.ok(continuity.length >= 1_500);
    const text = `CHARACTER CONTINUITY
${continuity}

NARRATION
Spoken line.

ON-SCREEN TEXT
Title

ASSET TYPE
image
`;
    const v = validateLabeledScenePrompt(text);
    assert.equal(v.ok, false);
    if (v.ok) return;
    assert.match(v.error, /no usable Visual Prompt section was found/i);
    assert.match(v.error, /Parsed lengths:/);
    assert.equal(
      v.error.includes("VISUAL PROMPT is required and must be non-empty"),
      false
    );
  });

  it("long continuity with empty VISUAL PROMPT body yields swallow diagnostic", () => {
    const continuity = "Preserve face and wardrobe. ".repeat(80);
    assert.ok(continuity.length >= 1_500);
    const text = `CHARACTER CONTINUITY
${continuity}

VISUAL PROMPT

NARRATION
Spoken line.

ON-SCREEN TEXT
Title

ASSET TYPE
image
`;
    const parsed = parseLabeledScenePrompt(text);
    assert.ok(parsed.recognizedSections.includes("visualPrompt"));
    const v = validateLabeledScenePrompt(text);
    assert.equal(v.ok, false);
    if (v.ok) return;
    assert.match(v.error, /no usable Visual Prompt section was found/i);
    assert.equal(
      v.error.includes("VISUAL PROMPT is required and must be non-empty"),
      false
    );
  });

  it("long continuity with short-but-present visualPrompt is accepted", () => {
    const continuity = "Preserve the same face across scenes. ".repeat(50);
    assert.ok(continuity.length >= 1_500);
    const visual = "A".repeat(120);
    const text = `CHARACTER CONTINUITY
${continuity}

VISUAL PROMPT
${visual}

NARRATION
Spoken line for the scene.

ON-SCREEN TEXT
Title line

ASSET TYPE
image
`;
    const parsed = parseLabeledScenePrompt(text);
    assert.ok(parsed.recognizedSections.includes("visualPrompt"));
    assert.equal(parsed.visualPrompt?.trim().length, 120);
    const v = validateLabeledScenePrompt(text);
    assert.equal(v.ok, true, v.ok ? "" : v.error);
  });

  it("routes a large CHARACTER+scene labeled paste without field contamination", () => {
    // Near field ceilings so total paste exceeds the old 16k gate.
    const identity = ("Identity lock: warm medium-brown skin, messy high bun. ").repeat(
      70
    ).slice(0, 3_900);
    const visual = (
      "Premium photorealistic vertical 9:16 bedroom still. Subject studies bottle. "
    )
      .repeat(110)
      .slice(0, 7_900);
    const motion = (
      "She opens the bottle, lifts the glass, drinks, and settles back. "
    )
      .repeat(110)
      .slice(0, 7_900);
    const text = `SCENE 1

CHARACTER NAME
Nighttime Woman

CHARACTER
${identity}

CHARACTER CONTINUITY
Preserve the same face, bun, and necklace across scenes.

VISUAL PROMPT
${visual}

NARRATION
Why is magnesium attracting so much attention as part of a bedtime routine?

ON-SCREEN TEXT
Why is magnesium attracting attention?

ASSET TYPE
video

MOTION PROMPT
${motion}
`;
    assert.ok(text.length > 16_000, `expected large paste, got ${text.length}`);
    assert.ok(
      text.length <= SCENE_PASTE_PROMPT_MAX_CHARS,
      `paste must fit gate, got ${text.length}`
    );
    const parsed = parseLabeledScenePrompt(text);
    assert.equal(parsed.character?.name, "Nighttime Woman");
    assert.match(parsed.character?.identityPrompt ?? "", /Identity lock/);
    assert.match(parsed.character?.continuityPrompt ?? "", /necklace/);
    assert.doesNotMatch(parsed.visualPrompt ?? "", /Identity lock/);
    assert.doesNotMatch(parsed.visualPrompt ?? "", /CHARACTER CONTINUITY/);
    assert.match(parsed.visualPrompt ?? "", /Premium photorealistic/);
    assert.match(parsed.narration ?? "", /magnesium/);
    assert.equal(parsed.assetType, "video");
    assert.match(parsed.motionPrompt ?? "", /opens the bottle/);
    assert.doesNotMatch(parsed.motionPrompt ?? "", /Identity lock/);
    const v = validateLabeledScenePrompt(text);
    assert.equal(v.ok, true, v.ok ? "" : v.error);
    if (!v.ok) return;
    assert.ok(v.character?.identityPrompt);
    assert.equal(v.fields.assetType, "video");
    assert.ok(v.fields.motionPrompt);
  });

  it("RECURRING CHARACTER inside VISUAL stays in visualPrompt", () => {
    const text = `VISUAL PROMPT

Recurring character:
A relatable woman in her early thirties.

NARRATION
Line.

ON-SCREEN TEXT
Title

ASSET TYPE
image
`;
    const parsed = parseLabeledScenePrompt(text);
    assert.equal(parsed.character, undefined);
    assert.match(parsed.visualPrompt ?? "", /Recurring character/);
    assert.match(parsed.visualPrompt ?? "", /early thirties/);
  });

  it("pasteHasRecognizedSectionHeaders is true for labeled briefs only", () => {
    assert.equal(pasteHasRecognizedSectionHeaders(FIXTURE), true);
    assert.equal(
      pasteHasRecognizedSectionHeaders(
        "A calm teal bedroom with soft lamp light and no section labels."
      ),
      false
    );
  });

  it("accepts a video brief without VISUAL PROMPT when narration and motion are present", () => {
    const text = `NARRATION
Same mineral on the shelf. One costs seven cents a serving.

ASSET TYPE
video

MOTION PROMPT
Animate this locked still only. Hold framing and all on-plate text.
`;
    const v = validateLabeledScenePrompt(text);
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.equal(v.fields.visualPrompt, "");
    assert.equal(v.fields.assetType, "video");
    assert.match(v.fields.motionPrompt ?? "", /locked still/i);
  });

  it("does not treat body words like narration as headings", () => {
    const parsed = parseLabeledScenePrompt(`VISUAL PROMPT

Subject looks calm during narration rehearsal lighting.

NARRATION

Spoken line here.

ON-SCREEN TEXT

Title

ASSET TYPE

image
`);
    assert.match(parsed.visualPrompt ?? "", /narration rehearsal/);
    assert.equal(parsed.narration, "Spoken line here.");
  });
});
