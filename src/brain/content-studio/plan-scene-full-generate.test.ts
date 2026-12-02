import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { composeEffectiveVeoPrompt } from "./compose-effective-veo-prompt";
import {
  OST_DEFAULT_ANIMATION_PRESET,
  OST_LAYOUT_VERSION,
} from "./on-screen-text-layout-metrics";
import { planSceneFullGenerate } from "./plan-scene-full-generate";
import type { SceneCard } from "./schemas/format-package";

const baseTarget = {
  visualPrompt: "Still plate prompt",
  narration: "Hook line for voice.",
  onScreenText: "TITLE\nSupport",
  voiceDirection: "Curious wellness presenter energy.",
  motionPrompt: "She lifts the glass and drinks.",
  assetType: "video" as const,
};

function scene(partial: Partial<SceneCard> & Pick<SceneCard, "id">): SceneCard {
  return {
    id: partial.id,
    order: partial.order ?? 0,
    durationSeconds: partial.durationSeconds ?? 8,
    narration: partial.narration ?? baseTarget.narration,
    onScreenText: partial.onScreenText ?? baseTarget.onScreenText,
    visualPrompt: partial.visualPrompt ?? baseTarget.visualPrompt,
    motionPrompt: partial.motionPrompt ?? baseTarget.motionPrompt,
    assetType: partial.assetType ?? "video",
    render: partial.render,
    voice: partial.voice,
    video: partial.video,
    composedVideo: partial.composedVideo,
  };
}

describe("planSceneFullGenerate", () => {
  it("fresh scene plans save + all generates (skip none for video)", () => {
    const plan = planSceneFullGenerate({
      scene: scene({ id: "s1" }),
      target: baseTarget,
      needsSave: true,
    });
    assert.equal(plan.save, true);
    assert.equal(plan.image, "generate");
    assert.equal(plan.voice, "generate");
    assert.equal(plan.veo, "generate");
    assert.equal(plan.compose, "generate");
  });

  it("keeps approved audio that has no recorded voice name", () => {
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        voice: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/voice.wav",
          scriptUsed: baseTarget.narration,
          voiceDirectionUsed: baseTarget.voiceDirection,
        },
      }),
      target: { ...baseTarget, narratorVoice: "Achird" },
      needsSave: false,
    });
    assert.equal(plan.voice, "reuse");
  });

  it("regenerates voice when the recorded narrator differs", () => {
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        voice: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/voice.wav",
          scriptUsed: baseTarget.narration,
          voiceDirectionUsed: baseTarget.voiceDirection,
          voiceNameUsed: "Achird",
        },
      }),
      target: { ...baseTarget, narratorVoice: "Puck" },
      needsSave: false,
    });
    assert.equal(plan.voice, "generate");
  });

  it("reuses an operator-accepted clip after the still was replaced", () => {
    const replacedStill = "https://cdn.example.com/still-2.png";
    const motion = "https://cdn.example.com/motion.mp4";
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        render: {
          status: "succeeded",
          assetUrl: replacedStill,
          visualPromptUsed: baseTarget.visualPrompt,
          assetTypeUsed: "video",
        },
        video: {
          status: "stale",
          assetUrl: motion,
          sourceImageUrl: "https://cdn.example.com/still.png",
          operatorAcceptedAsset: {
            stillUrl: replacedStill,
            motionPrompt: baseTarget.motionPrompt,
            acceptedAt: "2026-08-19T16:00:00.000Z",
          },
        },
      }),
      target: baseTarget,
      needsSave: false,
    });
    assert.equal(plan.image, "reuse");
    assert.equal(plan.veo, "reuse");
  });

  it("regenerates when the acceptance predates a newer still", () => {
    const motion = "https://cdn.example.com/motion.mp4";
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        render: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/still-3.png",
          visualPromptUsed: baseTarget.visualPrompt,
          assetTypeUsed: "video",
        },
        video: {
          status: "stale",
          assetUrl: motion,
          sourceImageUrl: "https://cdn.example.com/still.png",
          operatorAcceptedAsset: {
            stillUrl: "https://cdn.example.com/still-2.png",
            motionPrompt: baseTarget.motionPrompt,
            acceptedAt: "2026-08-19T16:00:00.000Z",
          },
        },
      }),
      target: baseTarget,
      needsSave: false,
    });
    assert.equal(plan.veo, "generate");
  });

  it("reuses all when provenance matches", () => {
    const still = "https://cdn.example.com/still.png";
    const motion = "https://cdn.example.com/motion.mp4";
    const voiceUrl = "https://cdn.example.com/voice.wav";
    const veoPrompt = composeEffectiveVeoPrompt({
      motionPrompt: baseTarget.motionPrompt,
      visualPrompt: baseTarget.visualPrompt,
      narration: baseTarget.narration,
      voiceDirection: baseTarget.voiceDirection,
    });
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        render: {
          status: "succeeded",
          assetUrl: still,
          visualPromptUsed: baseTarget.visualPrompt,
          assetTypeUsed: "video",
        },
        voice: {
          status: "succeeded",
          assetUrl: voiceUrl,
          scriptUsed: baseTarget.narration,
          voiceDirectionUsed: baseTarget.voiceDirection,
        },
        video: {
          status: "succeeded",
          assetUrl: motion,
          promptUsed: veoPrompt,
          sourceImageUrl: still,
        },
        composedVideo: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/final.mp4",
          onScreenTextUsed: baseTarget.onScreenText,
          voiceScriptUsed: baseTarget.narration,
          sourceVoiceUrl: voiceUrl,
          sourceVisualUrl: motion,
          sourceImageUrl: still,
          ostLayoutVersion: OST_LAYOUT_VERSION,
          ostAnimationPreset: OST_DEFAULT_ANIMATION_PRESET,
        },
      }),
      target: baseTarget,
      needsSave: false,
    });
    assert.deepEqual(plan, {
      save: false,
      image: "reuse",
      voice: "reuse",
      veo: "reuse",
      compose: "reuse",
    });
  });

  it("OST-only change regenerates compose only", () => {
    const still = "https://cdn.example.com/still.png";
    const motion = "https://cdn.example.com/motion.mp4";
    const voiceUrl = "https://cdn.example.com/voice.wav";
    const veoPrompt = composeEffectiveVeoPrompt({
      motionPrompt: baseTarget.motionPrompt,
      visualPrompt: baseTarget.visualPrompt,
      narration: baseTarget.narration,
      voiceDirection: baseTarget.voiceDirection,
    });
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        render: {
          status: "succeeded",
          assetUrl: still,
          visualPromptUsed: baseTarget.visualPrompt,
          assetTypeUsed: "video",
        },
        voice: {
          status: "succeeded",
          assetUrl: voiceUrl,
          scriptUsed: baseTarget.narration,
          voiceDirectionUsed: baseTarget.voiceDirection,
        },
        video: {
          status: "succeeded",
          assetUrl: motion,
          promptUsed: veoPrompt,
          sourceImageUrl: still,
        },
        composedVideo: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/final.mp4",
          onScreenTextUsed: "OLD TITLE",
          voiceScriptUsed: baseTarget.narration,
          sourceVoiceUrl: voiceUrl,
          sourceVisualUrl: motion,
        },
      }),
      target: { ...baseTarget, onScreenText: "NEW TITLE" },
      needsSave: true,
    });
    assert.equal(plan.save, true);
    assert.equal(plan.image, "reuse");
    assert.equal(plan.voice, "reuse");
    assert.equal(plan.veo, "reuse");
    assert.equal(plan.compose, "generate");
  });

  it("motion prompt change regenerates veo + compose", () => {
    const still = "https://cdn.example.com/still.png";
    const motion = "https://cdn.example.com/motion.mp4";
    const voiceUrl = "https://cdn.example.com/voice.wav";
    const oldVeo = composeEffectiveVeoPrompt({
      motionPrompt: baseTarget.motionPrompt,
      visualPrompt: baseTarget.visualPrompt,
      narration: baseTarget.narration,
      voiceDirection: baseTarget.voiceDirection,
    });
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        render: {
          status: "succeeded",
          assetUrl: still,
          visualPromptUsed: baseTarget.visualPrompt,
          assetTypeUsed: "video",
        },
        voice: {
          status: "succeeded",
          assetUrl: voiceUrl,
          scriptUsed: baseTarget.narration,
          voiceDirectionUsed: baseTarget.voiceDirection,
        },
        video: {
          status: "succeeded",
          assetUrl: motion,
          promptUsed: oldVeo,
          sourceImageUrl: still,
        },
        composedVideo: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/final.mp4",
          onScreenTextUsed: baseTarget.onScreenText,
          voiceScriptUsed: baseTarget.narration,
          sourceVoiceUrl: voiceUrl,
          sourceVisualUrl: motion,
        },
      }),
      target: { ...baseTarget, motionPrompt: "New motion only." },
      needsSave: true,
    });
    assert.equal(plan.image, "reuse");
    assert.equal(plan.voice, "reuse");
    assert.equal(plan.veo, "generate");
    assert.equal(plan.compose, "generate");
  });

  it("visual prompt change cascades image + veo + compose", () => {
    const still = "https://cdn.example.com/still.png";
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        render: {
          status: "succeeded",
          assetUrl: still,
          visualPromptUsed: baseTarget.visualPrompt,
          assetTypeUsed: "video",
        },
        voice: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/voice.wav",
          scriptUsed: baseTarget.narration,
          voiceDirectionUsed: baseTarget.voiceDirection,
        },
      }),
      target: { ...baseTarget, visualPrompt: "Changed still essay" },
      needsSave: true,
    });
    assert.equal(plan.image, "generate");
    assert.equal(plan.voice, "reuse");
    assert.equal(plan.veo, "generate");
    assert.equal(plan.compose, "generate");
  });

  it("image assetType skips veo", () => {
    const plan = planSceneFullGenerate({
      scene: scene({ id: "s1", assetType: "image" }),
      target: { ...baseTarget, assetType: "image", motionPrompt: "" },
      needsSave: false,
    });
    assert.equal(plan.veo, "skip");
    assert.equal(plan.image, "generate");
    assert.equal(plan.compose, "generate");
  });

  it("reuses an operator-imported motion clip without Veo provenance", () => {
    const still = "https://cdn.example.com/import.png";
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        visualPrompt: "",
        motionPrompt: "",
        render: {
          status: "succeeded",
          provider: "operator_import",
          assetUrl: still,
        },
        video: {
          status: "succeeded",
          provider: "operator_import",
          assetUrl: "https://cdn.example.com/clip.mp4",
          sourceImageUrl: still,
        },
      }),
      target: { ...baseTarget, visualPrompt: "", motionPrompt: "" },
      needsSave: false,
    });
    assert.equal(plan.image, "reuse");
    assert.equal(plan.veo, "reuse");
  });

  it("skips voice and compose for an uploaded MP4 with no narration", () => {
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        narration: "",
        onScreenText: "",
        visualPrompt: "",
        motionPrompt: "",
        render: {
          status: "succeeded",
          provider: "operator_import",
          assetUrl: "https://cdn.example.com/import.png",
        },
        video: {
          status: "succeeded",
          provider: "operator_import",
          assetUrl: "https://cdn.example.com/clip.mp4",
        },
      }),
      target: {
        ...baseTarget,
        narration: "",
        onScreenText: "",
        visualPrompt: "",
        motionPrompt: "",
      },
      needsSave: false,
    });
    assert.equal(plan.voice, "skip");
    assert.equal(plan.veo, "reuse");
    assert.equal(plan.compose, "skip");
  });

  it("reuses a stale operator_import still (empty visual, motion video)", () => {
    const still = "https://cdn.example.com/import.png";
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        visualPrompt: "",
        render: {
          status: "stale",
          provider: "operator_import",
          assetUrl: still,
          visualPromptUsed: "",
          assetTypeUsed: "image",
        },
      }),
      target: { ...baseTarget, visualPrompt: "" },
      needsSave: false,
    });
    assert.equal(plan.image, "reuse");
    assert.equal(plan.veo, "generate");
  });

  it("reuses operator_import still even when styleChanged", () => {
    const still = "https://cdn.example.com/import.png";
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        visualPrompt: "",
        render: {
          status: "succeeded",
          provider: "operator_import",
          assetUrl: still,
          visualPromptUsed: "",
          assetTypeUsed: "video",
        },
      }),
      target: { ...baseTarget, visualPrompt: "" },
      needsSave: false,
      styleChanged: true,
      characterChanged: true,
    });
    assert.equal(plan.image, "reuse");
    assert.equal(plan.voice, "generate");
    assert.equal(plan.veo, "generate");
    assert.equal(plan.compose, "generate");
  });

  it("styleChanged forces image even when visualPromptUsed matches", () => {
    const still = "https://cdn.example.com/still.png";
    const plan = planSceneFullGenerate({
      scene: scene({
        id: "s1",
        render: {
          status: "succeeded",
          assetUrl: still,
          visualPromptUsed: baseTarget.visualPrompt,
          assetTypeUsed: "video",
        },
      }),
      target: baseTarget,
      needsSave: true,
      styleChanged: true,
    });
    assert.equal(plan.image, "generate");
    assert.equal(plan.veo, "generate");
    assert.equal(plan.compose, "generate");
  });
});
