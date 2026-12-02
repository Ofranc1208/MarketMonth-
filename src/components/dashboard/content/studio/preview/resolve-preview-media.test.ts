import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  OST_LAYOUT_VERSION,
  resolveOstAnimationPreset,
} from "@/brain/content-studio/on-screen-text-spec";

import { resolvePreviewMedia } from "./resolve-preview-media";

function composedScene(overrides: {
  onScreenTextUsed?: string;
  voiceScriptUsed?: string;
  status?: string;
  ostAppearAfterUsed?: number;
  ostHideAtUsed?: number;
}) {
  return {
    composedVideo: {
      status: overrides.status ?? "succeeded",
      assetUrl: "https://cdn.example.com/scene.mp4",
      durationSeconds: 8,
      ostLayoutVersion: OST_LAYOUT_VERSION,
      ostAnimationPreset: resolveOstAnimationPreset(),
      onScreenTextUsed: overrides.onScreenTextUsed,
      voiceScriptUsed: overrides.voiceScriptUsed,
      ostAppearAfterUsed: overrides.ostAppearAfterUsed,
      ostHideAtUsed: overrides.ostHideAtUsed,
    },
    render: { assetUrl: "https://cdn.example.com/still.jpg" },
  };
}

describe("resolvePreviewMedia content currency", () => {
  it("hides composed when draft OST cleared vs burned-in text", () => {
    const media = resolvePreviewMedia(composedScene({ onScreenTextUsed: "OLD" }), {
      onScreenText: "",
      narration: "",
    });
    assert.equal(media.showingComposed, false);
    assert.equal(media.composedIsOutdatedByContent, true);
    assert.equal(media.composedIsCurrent, false);
    assert.equal(media.showingStill, true);
  });

  it("shows composed when target OST and narration match stamps", () => {
    const media = resolvePreviewMedia(
      composedScene({
        onScreenTextUsed: "TITLE",
        voiceScriptUsed: "Hello world",
      }),
      {
        onScreenText: "TITLE",
        narration: "Hello world",
      }
    );
    assert.equal(media.showingComposed, true);
    assert.equal(media.composedIsOutdatedByContent, false);
    assert.equal(media.composedIsCurrent, true);
  });

  it("treats missing *Used stamps as outdated when target has text", () => {
    const media = resolvePreviewMedia(composedScene({}), {
      onScreenText: "NEW TITLE",
      narration: "Spoken",
    });
    assert.equal(media.showingComposed, false);
    assert.equal(media.composedIsOutdatedByContent, true);
  });

  it("allows empty/empty match when layout-current", () => {
    const media = resolvePreviewMedia(
      composedScene({
        onScreenTextUsed: "",
        voiceScriptUsed: "",
      }),
      {
        onScreenText: "",
        narration: "",
      }
    );
    assert.equal(media.showingComposed, true);
    assert.equal(media.composedIsOutdatedByContent, false);
  });

  it("hides composed when hide-at cue no longer matches the burned stamp", () => {
    const media = resolvePreviewMedia(
      composedScene({
        onScreenTextUsed: "TITLE",
        voiceScriptUsed: "Hello world",
        ostHideAtUsed: 5,
      }),
      {
        onScreenText: "TITLE",
        narration: "Hello world",
        ostHideAtSeconds: 3,
      }
    );
    assert.equal(media.showingComposed, false);
    assert.equal(media.composedIsOutdatedByContent, true);
  });

  it("plays last-good Veo clip as Previous when the still changed", () => {
    const media = resolvePreviewMedia({
      motionPrompt: "Sip",
      render: { assetUrl: "https://cdn.example.com/new-still.png" },
      video: {
        status: "failed",
        lastSuccessfulAsset: {
          assetUrl: "https://cdn.example.com/old-motion.mp4",
          sourceImageUrl: "https://cdn.example.com/old-still.png",
          motionPromptUsed: "Sip",
        },
      },
    });
    assert.equal(media.veoUrl, "https://cdn.example.com/old-motion.mp4");
    assert.equal(media.showingVeo, true);
    assert.equal(media.veoIsPrevious, true);
    assert.equal(media.veoIsCurrent, false);
  });
});
