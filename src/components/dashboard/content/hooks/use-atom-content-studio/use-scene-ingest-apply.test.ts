import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  characterDraftIsEmpty,
  characterHintConflicts,
  ensureCharacterId,
  mergeCharacterHint,
} from "./package-edit-helpers";
import { headlinesFromIngestExtract } from "@/brain/content-studio";

import type { PrimaryCharacterDraft, SceneEditFields } from "./types";
import { EMPTY_EDITS, EMPTY_SCENE } from "./types";

/**
 * Mirrors applyExtractedToSelectedScene merge rules (no React): empty OST/motion
 * from extract must not wipe prior Manual draft values.
 */
function applyExtracted(
  prior: SceneEditFields,
  extracted: SceneEditFields
): SceneEditFields {
  const nextOst = extracted.onScreenText.trim()
    ? extracted.onScreenText
    : prior.onScreenText;
  const nextMotion = extracted.motionPrompt.trim()
    ? extracted.motionPrompt
    : prior.motionPrompt;
  const nextVoiceDirection = extracted.voiceDirection.trim()
    ? extracted.voiceDirection
    : prior.voiceDirection;
  return {
    visualPrompt: extracted.visualPrompt,
    narration: extracted.narration,
    voiceDirection: nextVoiceDirection,
    onScreenText: nextOst,
    ostAppearAfterSeconds: prior.ostAppearAfterSeconds,
    ostHideAtSeconds: prior.ostHideAtSeconds,
    ostTitleColor: prior.ostTitleColor,
    ostTitleColorHex: prior.ostTitleColorHex,
    ostHeadlines: headlinesFromIngestExtract(nextOst, prior.ostHeadlines),
    motionPrompt: nextMotion,
    assetType: extracted.assetType,
    characterId: prior.characterId,
    narratorVoice: prior.narratorVoice,
  };
}

describe("ingest draft apply merge", () => {
  it("includes motionPrompt from extract", () => {
    const next = applyExtracted(EMPTY_SCENE, {
      ...EMPTY_SCENE,
      visualPrompt: "Still",
      narration: "Spoken",
      onScreenText: "Title",
      motionPrompt: "She drinks water.",
      assetType: "video",
    });
    assert.equal(next.motionPrompt, "She drinks water.");
    assert.equal(next.assetType, "video");
  });

  it("empty extraction cannot wipe a valid onScreenText", () => {
    const next = applyExtracted(
      {
        ...EMPTY_SCENE,
        onScreenText: "Why is\nmagnesium\nattracting attention?",
      },
      {
        ...EMPTY_SCENE,
        visualPrompt: "Still",
        narration: "Spoken",
        onScreenText: "",
        motionPrompt: "",
        assetType: "image",
      }
    );
    assert.equal(
      next.onScreenText,
      "Why is\nmagnesium\nattracting attention?"
    );
  });

  it("existing motionPrompt survives image-only paste without motion", () => {
    const next = applyExtracted(
      {
        ...EMPTY_SCENE,
        motionPrompt: "Prior motion keep me",
        assetType: "video",
      },
      {
        ...EMPTY_SCENE,
        visualPrompt: "New still",
        narration: "New spoken",
        onScreenText: "New title",
        motionPrompt: "",
        assetType: "image",
      }
    );
    assert.equal(next.motionPrompt, "Prior motion keep me");
    assert.equal(next.assetType, "image");
  });

  it("preserves prior characterId when extract passes empty characterId", () => {
    const next = applyExtracted(
      { ...EMPTY_SCENE, characterId: "chr_prior" },
      {
        ...EMPTY_SCENE,
        visualPrompt: "Still",
        narration: "Spoken",
        onScreenText: "Title",
        motionPrompt: "",
        assetType: "image",
      }
    );
    assert.equal(next.characterId, "chr_prior");
  });

  it("maps voiceDirection from extract and preserves prior when empty", () => {
    const withDirection = applyExtracted(EMPTY_SCENE, {
      ...EMPTY_SCENE,
      visualPrompt: "Still",
      narration: "Spoken",
      voiceDirection: "Curious presenter energy.",
      onScreenText: "Title",
      assetType: "video",
    });
    assert.match(withDirection.voiceDirection, /Curious presenter/);

    const kept = applyExtracted(
      { ...EMPTY_SCENE, voiceDirection: "Keep me" },
      {
        ...EMPTY_SCENE,
        visualPrompt: "Still",
        narration: "Spoken",
        voiceDirection: "",
        onScreenText: "Title",
        assetType: "image",
      }
    );
    assert.equal(kept.voiceDirection, "Keep me");
  });

  it("merges CHARACTER sibling into primaryCharacter without wiping id/refs", () => {
    const prior: PrimaryCharacterDraft = {
      ...EMPTY_EDITS.primaryCharacter,
      id: "chr_existing",
      name: "Old Name",
      identityPrompt: "Old identity",
      continuityPrompt: "Old continuity",
      referenceImageUrl: "https://example.com/ref.png",
      status: "draft",
    };
    const merged = mergeCharacterHint(prior, {
      identityPrompt: "New identity lock",
      continuityPrompt: "New continuity lock",
    });
    assert.equal(merged.id, "chr_existing");
    assert.equal(merged.name, "Old Name");
    assert.equal(merged.identityPrompt, "New identity lock");
    assert.equal(merged.continuityPrompt, "New continuity lock");
    assert.equal(merged.referenceImageUrl, "https://example.com/ref.png");
  });

  it("absent CHARACTER sibling leaves primaryCharacter unchanged", () => {
    const prior = {
      ...EMPTY_EDITS.primaryCharacter,
      identityPrompt: "Keep me",
    };
    assert.deepEqual(mergeCharacterHint(prior, undefined), prior);
  });
});

describe("pasted CHARACTER block ownership", () => {
  const saved: PrimaryCharacterDraft = {
    ...EMPTY_EDITS.primaryCharacter,
    id: "chr_existing",
    name: "Mira",
    identityPrompt: "Woman, 30s, short black hair",
    continuityPrompt: "Same face and wardrobe",
  };

  it("treats a profile with no WHO text as empty so a paste can seed it", () => {
    assert.equal(characterDraftIsEmpty(EMPTY_EDITS.primaryCharacter), true);
    assert.equal(characterDraftIsEmpty(saved), false);
  });

  it("gives a seeded profile an id so the pasted scene can link to it", () => {
    const seeded = ensureCharacterId(
      mergeCharacterHint(EMPTY_EDITS.primaryCharacter, {
        name: "Mira",
        identityPrompt: "Woman, 30s",
      })
    );
    assert.match(seeded.id, /^chr_[0-9a-f]{12}$/);
    assert.equal(ensureCharacterId(saved).id, "chr_existing");
  });

  it("flags a paste that would rewrite a saved profile", () => {
    assert.equal(
      characterHintConflicts(saved, {
        identityPrompt: "Woman, 30s, short black hair",
      }),
      false,
      "identical text is not a conflict — the scene just links"
    );
    assert.equal(
      characterHintConflicts(saved, { identityPrompt: "Man, 40s, beard" }),
      true
    );
    assert.equal(characterHintConflicts(saved, undefined), false);
  });
});
