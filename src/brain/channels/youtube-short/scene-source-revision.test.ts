import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { youtubeShortFormatPackageSchema } from "@/brain/content-studio/schemas/format-package";

import { composeEffectiveVeoPrompt } from "./compose-effective-veo-prompt";
import { hashSceneRenderSource } from "./compose-effective-image-prompt";
import {
  currentImageSourceRevision,
  currentVideoSourceRevision,
  hashSceneComposeSource,
  hashSceneVideoSource,
} from "./scene-source-revision";
import { primaryCharacterSchema } from "./youtube-short-draft";

const CHARACTER = primaryCharacterSchema.parse({
  id: "chr_night",
  name: "Nighttime Woman",
  identityPrompt: "Warm medium-brown skin, messy bun.",
  continuityPrompt: "Preserve the same face, messy bun, and amber bottle.",
  status: "draft",
});

function pkg(opts: {
  characterId?: string;
  assetType?: "image" | "video";
  stillUrl?: string;
}) {
  return youtubeShortFormatPackageSchema.parse({
    id: "pkg_1",
    atomId: "atom_1",
    atomRevision: 1,
    formatId: "youtube_short",
    status: "draft",
    title: "Test Short",
    durationSeconds: 16,
    aspectRatio: "9:16",
    hook: "Hook",
    voiceoverPrompt: "VO",
    imagePrompt: "Metaphor",
    script: "Script body",
    primaryCharacter: CHARACTER,
    scenes: [
      {
        id: "scene_a",
        order: 0,
        durationSeconds: 8,
        narration: "Why is magnesium attracting attention?",
        onScreenText: "Why is magnesium attracting attention?",
        visualPrompt: "Premium photorealistic vertical bedroom still.",
        motionPrompt: "She opens the bottle, lifts the glass, drinks, and settles.",
        assetType: opts.assetType ?? "video",
        characterId: opts.characterId,
        render: opts.stillUrl
          ? {
              status: "succeeded" as const,
              assetUrl: opts.stillUrl,
              assetRef: "localmedia://still",
              updatedAt: new Date().toISOString(),
            }
          : undefined,
      },
      {
        id: "scene_b",
        order: 1,
        durationSeconds: 8,
        narration: "Two",
        onScreenText: "B",
        visualPrompt: "Still B",
        assetType: "image",
      },
    ],
    audienceAction: "Follow",
    evidenceRefs: [],
    unresolvedResearch: [],
    warnings: [],
    generation: {
      templateVersion: "t1",
      adapterVersion: "a1",
      idempotencyKey: "k1",
    },
  });
}

describe("scene-source-revision prepare/verify parity", () => {
  it("video revision matches for unlinked scene with non-empty package continuity", () => {
    const shortPkg = pkg({
      stillUrl: "http://localhost:3500/api/media/test/still.jpg",
    });
    const scene = shortPkg.scenes[0]!;
    // Simulate prepare's veoPrompt (gated) vs the shared SoT used by prepare+verify.
    const prepareVeoPrompt = composeEffectiveVeoPrompt({
      motionPrompt: (scene.motionPrompt ?? "").trim(),
      visualPrompt: scene.visualPrompt.trim(),
      characterContinuity: undefined,
      narration: scene.narration,
      voiceDirection: scene.voiceDirection,
    });
    const prepareHash = hashSceneVideoSource({
      veoPrompt: prepareVeoPrompt,
      sourceImageUrl: scene.render!.assetUrl!,
    });
    const shared = currentVideoSourceRevision(scene, shortPkg);
    assert.equal(shared, prepareHash);
    assert.equal(
      prepareVeoPrompt,
      composeEffectiveVeoPrompt({
        motionPrompt: (scene.motionPrompt ?? "").trim(),
        visualPrompt: scene.visualPrompt.trim(),
        characterContinuity: CHARACTER.continuityPrompt,
        narration: scene.narration,
        voiceDirection: scene.voiceDirection,
      }),
      "I2V must omit continuity so appearance locks cannot change the Veo payload"
    );
  });

  it("video revision matches for linked scene (continuity omitted from I2V)", () => {
    const shortPkg = pkg({
      characterId: CHARACTER.id,
      stillUrl: "http://localhost:3500/api/media/test/still.jpg",
    });
    const scene = shortPkg.scenes[0]!;
    const prepareVeoPrompt = composeEffectiveVeoPrompt({
      motionPrompt: (scene.motionPrompt ?? "").trim(),
      visualPrompt: scene.visualPrompt.trim(),
      characterContinuity: CHARACTER.continuityPrompt,
      narration: scene.narration,
      voiceDirection: scene.voiceDirection,
    });
    const prepareHash = hashSceneVideoSource({
      veoPrompt: prepareVeoPrompt,
      sourceImageUrl: scene.render!.assetUrl!,
    });
    assert.equal(currentVideoSourceRevision(scene, shortPkg), prepareHash);
  });

  it("image revision includes characterLinked for linked and unlinked scenes", () => {
    const unlinked = pkg({ assetType: "image" });
    const linked = pkg({ assetType: "image", characterId: CHARACTER.id });
    const unlinkedScene = unlinked.scenes[0]!;
    const linkedScene = linked.scenes[0]!;

    assert.equal(
      currentImageSourceRevision(unlinkedScene, unlinked),
      hashSceneRenderSource({
        visualPrompt: unlinkedScene.visualPrompt,
        assetType: "image",
        characterLinked: false,
      })
    );
    assert.equal(
      currentImageSourceRevision(linkedScene, linked),
      hashSceneRenderSource({
        visualPrompt: linkedScene.visualPrompt,
        assetType: "image",
        characterLinked: true,
      })
    );
    assert.notEqual(
      currentImageSourceRevision(unlinkedScene, unlinked),
      currentImageSourceRevision(linkedScene, linked),
      "linking the character must change the image revision"
    );
  });

  it("compose hash changes when OST hide-at cue changes", () => {
    const base = {
      onScreenText: "Why is magnesium attracting attention?",
      narration: "Why is magnesium attracting attention?",
      voiceScriptUsed: "Why is magnesium attracting attention?",
      sourceVoiceUrl: "http://localhost:3500/api/media/test/voice.wav",
      sourceVisualUrl: "http://localhost:3500/api/media/test/still.jpg",
      ostLayoutVersion: 11,
      ostAnimationPreset: "stagger-fade-slide",
      ostAppearAfterSeconds: 0.5,
      ostHideAtSeconds: 5,
    };
    const hideFive = hashSceneComposeSource(base);
    const hideThree = hashSceneComposeSource({
      ...base,
      ostHideAtSeconds: 3,
    });
    const defaultCues = hashSceneComposeSource({
      ...base,
      ostAppearAfterSeconds: null,
      ostHideAtSeconds: null,
    });
    assert.notEqual(hideFive, hideThree);
    assert.notEqual(hideFive, defaultCues);
    assert.equal(
      hashSceneComposeSource({ ...base, ostHideAtSeconds: 5 }),
      hideFive
    );
    assert.notEqual(
      hashSceneComposeSource({ ...base, ostTitleColor: "yellow" }),
      hashSceneComposeSource({ ...base, ostTitleColor: "sage" })
    );
    assert.notEqual(
      hashSceneComposeSource({ ...base, ostTitleColor: "red" }),
      hashSceneComposeSource({ ...base, ostTitleColor: "sage" })
    );
    assert.notEqual(
      hashSceneComposeSource({ ...base, ostTitleColorHex: "#AABBCC" }),
      hashSceneComposeSource({ ...base, ostTitleColorHex: null })
    );
    assert.notEqual(
      hashSceneComposeSource({
        ...base,
        ostHeadlines: [
          { text: "Taking Vitamin D?", color: "cream", size: "m" },
          {
            text: "One detail matters.",
            color: "yellow",
            appearAfterSeconds: 2.2,
            size: "l",
          },
        ],
      }),
      hashSceneComposeSource({
        ...base,
        ostHeadlines: [
          { text: "Taking Vitamin D?", color: "cream", size: "m" },
          {
            text: "One detail matters.",
            color: "yellow",
            appearAfterSeconds: 2.5,
            size: "l",
          },
        ],
      })
    );
    assert.notEqual(
      hashSceneComposeSource({
        ...base,
        ostHeadlines: [
          { text: "H1", color: "cream" },
          { text: "H2", color: "yellow" },
        ],
      }),
      hashSceneComposeSource({
        ...base,
        ostHeadlines: [
          { text: "H1", color: "cream" },
          { text: "H2", color: "red" },
        ],
      })
    );
  });
});
