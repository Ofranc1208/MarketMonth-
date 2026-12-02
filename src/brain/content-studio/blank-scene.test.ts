import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SceneCard } from "@/brain/content-studio/schemas/format-package";

import { filledScenesInOrder, isBlankScene } from "./blank-scene";

function slot(overrides: Partial<SceneCard> = {}): SceneCard {
  return {
    id: "s",
    order: 0,
    durationSeconds: 5,
    narration: "",
    visualPrompt: "",
    ...overrides,
  };
}

describe("isBlankScene", () => {
  it("is true for an untouched scaffold slot (whitespace counts as empty)", () => {
    assert.equal(isBlankScene(slot()), true);
    assert.equal(
      isBlankScene(slot({ narration: "   ", visualPrompt: "\n", onScreenText: " " })),
      true
    );
  });

  it("is false once any prompt text exists", () => {
    assert.equal(isBlankScene(slot({ narration: "hi" })), false);
    assert.equal(isBlankScene(slot({ visualPrompt: "a desk" })), false);
    assert.equal(isBlankScene(slot({ motionPrompt: "slow push" })), false);
    assert.equal(isBlankScene(slot({ onScreenText: "TITLE" })), false);
  });

  it("is false once any asset exists — including an uploaded still or clip", () => {
    assert.equal(
      isBlankScene(
        slot({
          render: {
            status: "succeeded",
            assetUrl: "https://cdn.example.com/still.png",
            provider: "operator_import",
          },
        })
      ),
      false
    );
    assert.equal(
      isBlankScene(
        slot({
          video: {
            status: "stale",
            lastSuccessfulAsset: {
              assetUrl: "https://cdn.example.com/clip.mp4",
              assetRef: "ref",
            },
          } as SceneCard["video"],
        })
      ),
      false
    );
    assert.equal(
      isBlankScene(
        slot({
          composedVideo: {
            status: "succeeded",
            assetUrl: "https://cdn.example.com/scene.mp4",
          },
        })
      ),
      false
    );
  });

  it("filledScenesInOrder drops blanks and sorts by order", () => {
    const out = filledScenesInOrder([
      slot({ id: "c", order: 2, narration: "third" }),
      slot({ id: "b", order: 1 }),
      slot({ id: "a", order: 0, visualPrompt: "first" }),
    ]);
    assert.deepEqual(
      out.map((s) => s.id),
      ["a", "c"]
    );
  });
});
