import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { youtubeShortFormatPackageSchema } from "@/brain/content-studio/schemas/format-package";

import {
  applyDurableEditsToShortPackage,
  applyEffectiveFieldsToShortPackage,
  mergeDurableEdits,
} from "./durable-edits";
import { increaseShortSceneCount } from "./scene-structure";
import {
  primaryCharacterSchema,
  youtubeShortDurableEditsSchema,
} from "./youtube-short-draft";

function basePkg() {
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
    scenes: [
      {
        id: "scene_a",
        order: 0,
        durationSeconds: 8,
        narration: "One",
        onScreenText: "A",
        visualPrompt: "Still A",
        assetType: "image",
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

describe("primaryCharacter durable persistence", () => {
  it("accepts primaryCharacter-only durable edits via refine", () => {
    const character = primaryCharacterSchema.parse({
      id: "chr_1",
      name: "Nighttime Woman",
      identityPrompt: "Warm medium-brown skin, messy bun.",
      continuityPrompt: "Preserve the same face.",
      status: "draft",
    });
    const parsed = youtubeShortDurableEditsSchema.safeParse({
      primaryCharacter: character,
    });
    assert.equal(parsed.success, true);
  });

  it("accepts characterId-only scene edits via refine", () => {
    const parsed = youtubeShortDurableEditsSchema.safeParse({
      scenes: { scene_a: { characterId: "chr_1" } },
    });
    assert.equal(parsed.success, true);
  });

  it("older bundles without character still load", () => {
    const pkg = basePkg();
    assert.equal(pkg.primaryCharacter, undefined);
    assert.equal(pkg.scenes[0]?.characterId, undefined);
  });

  it("merges primaryCharacter and links two scenes to the same id", () => {
    const character = primaryCharacterSchema.parse({
      id: "chr_shared",
      name: "Nighttime Woman",
      identityPrompt: "Identity",
      continuityPrompt: "Continuity",
      status: "locked",
      referenceImageUrl: "https://example.com/ref.png",
    });
    const edited = applyDurableEditsToShortPackage(basePkg(), {
      primaryCharacter: character,
      scenes: {
        scene_a: { characterId: "chr_shared" },
        scene_b: { characterId: "chr_shared" },
      },
    });
    assert.equal(edited.primaryCharacter?.id, "chr_shared");
    assert.equal(edited.scenes[0]?.characterId, "chr_shared");
    assert.equal(edited.scenes[1]?.characterId, "chr_shared");
    assert.equal(edited.durableEdits?.primaryCharacter?.name, "Nighttime Woman");
  });

  it("mergeDurableEdits preserves prior primaryCharacter when omitted", () => {
    const character = primaryCharacterSchema.parse({
      id: "chr_keep",
      name: "Keep Me",
      identityPrompt: "Identity",
      continuityPrompt: "Continuity",
      status: "draft",
    });
    const existing = mergeDurableEdits(undefined, {
      primaryCharacter: character,
    });
    const merged = mergeDurableEdits(existing, {
      globalVisualStyle: "Moody teal",
    });
    assert.equal(merged.primaryCharacter?.id, "chr_keep");
    assert.equal(merged.globalVisualStyle, "Moody teal");
  });

  it("new scenes start with no character — presence is per scene", () => {
    const withCharacter = applyEffectiveFieldsToShortPackage({
      ...basePkg(),
      primaryCharacter: primaryCharacterSchema.parse({
        id: "chr_mira",
        name: "Mira",
        identityPrompt: "Id",
        continuityPrompt: "Cont",
        status: "draft",
      }),
    });
    const result = increaseShortSceneCount(withCharacter, 3);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    const added = result.package.scenes.find((s) =>
      result.addedSceneIds.includes(s.id)
    );
    assert.equal(
      added?.characterId,
      undefined,
      "a fresh scene may be a product shot or a text slide"
    );
  });
});
