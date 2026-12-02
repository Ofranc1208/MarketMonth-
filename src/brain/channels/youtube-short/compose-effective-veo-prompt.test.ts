import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { composeEffectiveVeoPrompt } from "./compose-effective-veo-prompt";

describe("composeEffectiveVeoPrompt", () => {
  it("is motion-only and never dumps the still essay or identity lock", () => {
    const motion =
      "The woman glances toward the phone, gives a small natural smile, then looks back down. Slow polished push-in.";
    const visual =
      "Premium photorealistic vertical 9:16 editorial wellness lifestyle image set in a cozy upscale bedroom with many more photography details ".repeat(
        8
      );
    const out = composeEffectiveVeoPrompt({
      motionPrompt: motion,
      visualPrompt: visual,
      characterContinuity:
        "Preserve exact face, same hairstyle, wardrobe, body proportions, bedroom lighting.",
    });

    assert.ok(out.startsWith(motion));
    assert.match(out, /the woman/i);
    assert.match(out, /slow polished push-in/i);
    assert.match(out, /existing vertical framing/i);
    assert.match(out, /do not introduce new text overlays/i);
    assert.match(out, /new objects/i);

    assert.doesNotMatch(out, /Preserve identity/i);
    assert.doesNotMatch(out, /Preserve face/i);
    assert.doesNotMatch(out, /hairstyle/i);
    assert.doesNotMatch(out, /wardrobe/i);
    assert.doesNotMatch(out, /body proportions/i);
    assert.doesNotMatch(out, /bedroom/i);
    assert.doesNotMatch(out, /lighting/i);
    assert.doesNotMatch(out, /composition consistent with/i);
    assert.doesNotMatch(out, /Premium photorealistic/i);
    assert.doesNotMatch(out, /Preserve exact face/i);
    assert.ok(out.length < visual.length);
  });

  it("omits characterContinuity even when a character is linked", () => {
    const out = composeEffectiveVeoPrompt({
      motionPrompt: "The subject makes a subtle hand movement.",
      visualPrompt: "Still plate of a woman in a bedroom.",
      characterContinuity: "Preserve the same face and messy bun.",
    });
    assert.ok(out.startsWith("The subject makes a subtle hand movement."));
    assert.match(out, /the subject/i);
    assert.match(out, /subtle hand movement/i);
    assert.doesNotMatch(out, /messy bun/i);
    assert.doesNotMatch(out, /Preserve the same face/i);
    assert.doesNotMatch(out, /bedroom/i);
    assert.match(out, /No dialogue/);
    assert.equal(
      composeEffectiveVeoPrompt({
        motionPrompt: "The subject makes a subtle hand movement.",
        visualPrompt: "Different still essay",
        characterContinuity: "Another appearance lock",
      }),
      out
    );
  });

  it("quotes narration once and keeps delivery unspoken", () => {
    const line = "Today, we'll discover how many sugar calories two daily gummies add.";
    const delivery =
      "Friendly and curious. Lightly emphasize sugar calories. Do not add a greeting.";
    const out = composeEffectiveVeoPrompt({
      motionPrompt: "Slowly zoom out and pan toward screen-left.",
      visualPrompt: "Kitchen presenter still.",
      narration: line,
      voiceDirection: delivery,
    });
    assert.equal(out.split(line).length - 1, 1);
    assert.match(out, /Do not speak these instructions aloud/);
    assert.match(out, /Synchronize the mouth/);
    assert.doesNotMatch(out, /No dialogue/);
    assert.doesNotMatch(out, /Welcome back/);
  });

  it("does not repeat a line the motion prompt already speaks", () => {
    const line = "Gummies or capsules—which team are you on?";
    const motion = `SPOKEN DIALOGUE:\nHe says exactly:\n"${line}"`;
    const out = composeEffectiveVeoPrompt({
      motionPrompt: motion,
      visualPrompt: "Still",
      narration: `Style direction:\nSpeak only:\n"${line}"`,
      voiceDirection: "",
    });
    assert.equal(out.split(line).length - 1, 1);
    assert.doesNotMatch(out, /Style direction/);
    assert.doesNotMatch(out, /No dialogue/);
  });

  it("forbids invented speech when narration is empty", () => {
    const out = composeEffectiveVeoPrompt({
      motionPrompt: "Slow zoom out. Both hands stay empty.",
      visualPrompt: "Still",
    });
    assert.match(out, /No dialogue\. No speech\. No greeting/);
    assert.doesNotMatch(out, /Welcome back/);
  });
});
