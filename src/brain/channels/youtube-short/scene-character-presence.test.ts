import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SceneCard } from "../../content-studio/schemas/format-package";
import { hashSceneRenderSource } from "./compose-effective-image-prompt";
import { resolveEffectiveScene } from "./durable-edits";
import {
  isSceneCharacterLinked,
  youtubeShortDurableSceneEditSchema,
} from "./youtube-short-draft";

const CHARACTER = { id: "chr_mira" };

function sceneCard(partial: Partial<SceneCard> = {}): SceneCard {
  return {
    id: "sm_1",
    order: 0,
    durationSeconds: 5,
    narration: "Spoken line",
    onScreenText: "Title",
    visualPrompt: "Product macro on a bench",
    assetType: "image",
    ...partial,
  };
}

describe("per-scene character presence", () => {
  it("links only when the scene points at the Short's character", () => {
    assert.equal(isSceneCharacterLinked({ characterId: "chr_mira" }, CHARACTER), true);
    assert.equal(isSceneCharacterLinked({}, CHARACTER), false);
    assert.equal(isSceneCharacterLinked({ characterId: "" }, CHARACTER), false);
    assert.equal(isSceneCharacterLinked({ characterId: "  " }, CHARACTER), false);
    assert.equal(
      isSceneCharacterLinked({ characterId: "chr_other" }, CHARACTER),
      false,
      "a stale id from a deleted character must not pull identity text in"
    );
    assert.equal(
      isSceneCharacterLinked({ characterId: "chr_mira" }, undefined),
      false,
      "no profile means no character, whatever the scene carries"
    );
  });

  it("an empty durable characterId unlinks the scene", () => {
    const linked = resolveEffectiveScene(
      sceneCard({ characterId: "chr_mira" }),
      undefined,
      undefined
    );
    assert.equal(linked.characterId, "chr_mira");

    const unlinked = resolveEffectiveScene(
      sceneCard({ characterId: "chr_mira" }),
      { visualPrompt: "p", narration: "n", assetType: "image", characterId: "chr_mira" },
      { characterId: "" }
    );
    assert.equal(
      "characterId" in unlinked,
      false,
      "the scene card carries a real id or no key — never an empty string"
    );
  });

  it("scene edits accept an empty characterId as an explicit unlink", () => {
    const parsed = youtubeShortDurableSceneEditSchema.parse({ characterId: "" });
    assert.equal(parsed.characterId, "");
  });

  it("toggling character presence marks the still stale", () => {
    const withCharacter = hashSceneRenderSource({
      visualPrompt: "Product macro on a bench",
      assetType: "image",
      characterLinked: true,
    });
    const withoutCharacter = hashSceneRenderSource({
      visualPrompt: "Product macro on a bench",
      assetType: "image",
      characterLinked: false,
    });
    assert.notEqual(withCharacter, withoutCharacter);
    assert.equal(
      withoutCharacter,
      hashSceneRenderSource({
        visualPrompt: "Product macro on a bench",
        assetType: "image",
      }),
      "an absent flag means no character, so old hashes stay valid"
    );
  });
});
