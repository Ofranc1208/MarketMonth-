import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { youtubeShortFormatPackageSchema } from "@/brain/content-studio/schemas/format-package";

import { composeEffectiveVeoPrompt } from "./compose-effective-veo-prompt";
import { hashSceneRenderSource } from "./compose-effective-image-prompt";
import {
  currentImageSourceRevision,
  currentVideoSourceRevision,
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
    });
    const prepareHash = hashSceneVideoSource({
      veoPrompt: prepareVeoPrompt,
      sourceImageUrl: scene.render!.assetUrl!,
    });
    const shared = currentVideoSourceRevision(scene, shortPkg);
    assert.equal(shared, prepareHash);
    assert.notEqual(
      prepareVeoPrompt,
      composeEffectiveVeoPrompt({
        motionPrompt: (scene.motionPrompt ?? "").trim(),
        visualPrompt: scene.visualPrompt.trim(),
        characterContinuity: CHARACTER.continuityPrompt,
      }),
      "ungated continuity must change the Veo prompt — otherwise the bug is latent"
    );
  });

  it("video revision matches for linked scene (continuity included)", () => {
    const shortPkg = pkg({
      characterId: CHARACTER.id,
      stillUrl: "http://localhost:3500/api/media/test/still.jpg",
    });
    const scene = shortPkg.scenes[0]!;
    const prepareVeoPrompt = composeEffectiveVeoPrompt({
      motionPrompt: (scene.motionPrompt ?? "").trim(),
      visualPrompt: scene.visualPrompt.trim(),
      characterContinuity: CHARACTER.continuityPrompt,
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
});
