import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { YouTubeShortFormatPackage } from "@/brain/content-studio/schemas/format-package";

import {
  applyAssetStaleRules,
  computeSceneStaleFlags,
  isAssetCurrent,
  isAssetStale,
} from "./asset-stale-rules";

function baseScene(overrides: Record<string, unknown> = {}) {
  return {
    id: "scene_1",
    order: 0,
    durationSeconds: 5,
    narration: "Hello world",
    onScreenText: "HELLO",
    visualPrompt: "A product on a desk",
    assetType: "image" as const,
    ...overrides,
  };
}

function basePkg(
  scenes: ReturnType<typeof baseScene>[]
): YouTubeShortFormatPackage {
  return {
    id: "pkg_1",
    atomId: "atom_1",
    atomRevision: 1,
    formatId: "youtube_short",
    status: "draft",
    title: "Test",
    durationSeconds: 15,
    aspectRatio: "9:16",
    hook: "Hook",
    voiceoverPrompt: "VO",
    imagePrompt: "IMG",
    script: "Script",
    scenes: scenes as YouTubeShortFormatPackage["scenes"],
    audienceAction: "Follow",
    evidenceRefs: [],
    unresolvedResearch: [],
    warnings: [],
    generation: {
      templateVersion: "t1",
      adapterVersion: "a1",
      idempotencyKey: "k1",
    },
  };
}

describe("computeSceneStaleFlags", () => {
  it("marks composed stale when OST hide-at cue changes", () => {
    const before = baseScene({ ostHideAtSeconds: 5 });
    const after = baseScene({ ostHideAtSeconds: 3 });
    const flags = computeSceneStaleFlags(before, after);
    assert.equal(flags.composedVideo, true);
    assert.equal(flags.voice, false);
    assert.equal(flags.render, false);
  });

  it("marks composed stale when on-screen text changes", () => {
    const before = baseScene();
    const after = baseScene({ onScreenText: "NEW TITLE" });
    const flags = computeSceneStaleFlags(before, after);
    assert.equal(flags.composedVideo, true);
    assert.equal(flags.voice, false);
    assert.equal(flags.render, false);
  });

  it("marks voice and composed stale when narration changes", () => {
    const before = baseScene();
    const after = baseScene({ narration: "New narration" });
    const flags = computeSceneStaleFlags(before, after);
    assert.equal(flags.voice, true);
    assert.equal(flags.composedVideo, true);
    assert.equal(flags.render, false);
  });

  it("marks voice and composed stale when voiceDirection changes", () => {
    const before = baseScene({ voiceDirection: "Calm read" });
    const after = baseScene({ voiceDirection: "Curious energy" });
    const flags = computeSceneStaleFlags(before, after);
    assert.equal(flags.voice, true);
    assert.equal(flags.composedVideo, true);
    assert.equal(flags.render, false);
  });

  it("marks render, video, and composed when visualPrompt changes", () => {
    const before = baseScene();
    const after = baseScene({ visualPrompt: "Different still" });
    const flags = computeSceneStaleFlags(before, after);
    assert.equal(flags.render, true);
    assert.equal(flags.video, true);
    assert.equal(flags.composedVideo, true);
  });

  it("marks the visual stale when the character joins or leaves the scene", () => {
    const joined = computeSceneStaleFlags(
      baseScene(),
      baseScene({ characterId: "chr_mira" })
    );
    assert.equal(joined.render, true);
    assert.equal(joined.video, true);
    assert.equal(joined.composedVideo, true);
    assert.equal(joined.voice, false, "voice does not depend on the character");

    const left = computeSceneStaleFlags(
      baseScene({ characterId: "chr_mira" }),
      baseScene()
    );
    assert.equal(left.render, true);
  });

  it("does not stale an operator-imported still when switching to Motion video", () => {
    const imported = {
      status: "succeeded" as const,
      provider: "operator_import",
      assetUrl: "https://cdn.example.com/import.png",
    };
    const flags = computeSceneStaleFlags(
      baseScene({ assetType: "image", render: imported }),
      baseScene({
        assetType: "video",
        motionPrompt: "Glow pulses behind the bottle.",
        render: imported,
      })
    );
    assert.equal(flags.render, false);
    assert.equal(flags.video, true);
    assert.equal(flags.composedVideo, true);
    assert.equal(flags.voice, false);
  });

  it("does not stale an operator-imported clip when motion prompt is filled", () => {
    const importedVideo = {
      status: "succeeded" as const,
      provider: "operator_import",
      assetUrl: "https://cdn.example.com/clip.mp4",
    };
    const flags = computeSceneStaleFlags(
      baseScene({
        assetType: "video",
        motionPrompt: "",
        video: importedVideo,
      }),
      baseScene({
        assetType: "video",
        motionPrompt: "Slow push-in.",
        video: importedVideo,
      })
    );
    assert.equal(flags.video, false);
    assert.equal(flags.composedVideo, true);
  });
});

describe("applyAssetStaleRules", () => {
  it("sets composedVideo status to stale after OST edit and preserves URL", () => {
    const before = basePkg([
      baseScene({
        composedVideo: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/old.mp4",
          onScreenTextUsed: "HELLO",
        },
        voice: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/voice.mp3",
          scriptUsed: "Hello world",
          durationSeconds: 2.5,
        },
      }),
    ]);
    const after = basePkg([
      baseScene({
        onScreenText: "CHANGED",
        composedVideo: before.scenes[0]!.composedVideo,
        voice: before.scenes[0]!.voice,
      }),
    ]);

    const next = applyAssetStaleRules(before, after);
    assert.equal(next.scenes[0]!.composedVideo?.status, "stale");
    assert.equal(
      next.scenes[0]!.composedVideo?.assetUrl,
      "https://cdn.example.com/old.mp4"
    );
    assert.equal(next.scenes[0]!.voice?.status, "succeeded");
    assert.equal(isAssetStale(next.scenes[0]!.composedVideo?.status), true);
    assert.equal(isAssetCurrent(next.scenes[0]!.composedVideo?.status), false);
  });

  it("sets voice and composed stale after narration edit", () => {
    const before = basePkg([
      baseScene({
        voice: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/voice.mp3",
          scriptUsed: "Hello world",
          durationSeconds: 2.5,
        },
        composedVideo: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/old.mp4",
        },
      }),
    ]);
    const after = basePkg([
      baseScene({
        narration: "Changed narration",
        voice: before.scenes[0]!.voice,
        composedVideo: before.scenes[0]!.composedVideo,
      }),
    ]);

    const next = applyAssetStaleRules(before, after);
    assert.equal(next.scenes[0]!.voice?.status, "stale");
    assert.equal(next.scenes[0]!.composedVideo?.status, "stale");
  });

  it("a character edit only touches the scenes the character is in", () => {
    const succeededImage = {
      status: "succeeded" as const,
      assetUrl: "https://cdn.example.com/still.png",
    };
    const character = {
      id: "chr_mira",
      name: "Mira",
      identityPrompt: "Woman, 30s, short black hair",
      continuityPrompt: "Same face and wardrobe",
      status: "draft" as const,
    };
    const before = basePkg([
      baseScene({ id: "scene_1", characterId: "chr_mira", render: succeededImage }),
      baseScene({ id: "scene_2", order: 1, render: succeededImage }),
    ]);
    before.primaryCharacter = character;
    const after = basePkg([
      baseScene({ id: "scene_1", characterId: "chr_mira", render: succeededImage }),
      baseScene({ id: "scene_2", order: 1, render: succeededImage }),
    ]);
    after.primaryCharacter = {
      ...character,
      identityPrompt: "Woman, 30s, long red hair",
    };

    const next = applyAssetStaleRules(before, after);
    assert.equal(next.scenes[0]!.render?.status, "stale");
    assert.equal(
      next.scenes[1]!.render?.status,
      "succeeded",
      "a scene with no character must not be invalidated by a character edit"
    );
  });

  it("keeps existing plates succeeded when a scene is inserted mid-board", () => {
    const imported = {
      status: "succeeded" as const,
      provider: "operator_import",
      assetUrl: "https://cdn.example.com/import.png",
    };
    const voice = {
      status: "succeeded" as const,
      assetUrl: "https://cdn.example.com/v.mp3",
    };
    const video = {
      status: "succeeded" as const,
      assetUrl: "https://cdn.example.com/m.mp4",
    };
    const compose = {
      status: "succeeded" as const,
      assetUrl: "https://cdn.example.com/c.mp4",
    };
    const before = basePkg([
      baseScene({
        id: "scene_1",
        render: imported,
        voice,
        video,
        composedVideo: compose,
      }),
      baseScene({
        id: "scene_2",
        order: 1,
        render: imported,
        voice,
        video,
        composedVideo: compose,
      }),
    ]);
    before.finalShort = {
      status: "succeeded",
      assetUrl: "https://cdn.example.com/final.mp4",
      sourceHash: "abc",
      assemblyVersion: "manual-short-concat-v1",
    };
    const after = basePkg([
      baseScene({
        id: "scene_1",
        order: 0,
        render: imported,
        voice,
        video,
        composedVideo: compose,
      }),
      baseScene({
        id: "sm_new",
        order: 1,
        narration: "",
        visualPrompt: "",
      }),
      baseScene({
        id: "scene_2",
        order: 2,
        render: imported,
        voice,
        video,
        composedVideo: compose,
      }),
    ]);
    after.finalShort = before.finalShort;
    const next = applyAssetStaleRules(before, after);
    assert.equal(next.scenes[0]!.render?.status, "succeeded");
    assert.equal(next.scenes[0]!.voice?.status, "succeeded");
    assert.equal(next.scenes[0]!.video?.status, "succeeded");
    assert.equal(next.scenes[0]!.composedVideo?.status, "succeeded");
    assert.equal(next.scenes[2]!.render?.status, "succeeded");
    assert.equal(next.finalShort?.status, "stale");
  });

  it("invalidates finalShort when scene order/set changes", () => {
    const before = basePkg([
      baseScene({ id: "scene_1", order: 0 }),
      baseScene({ id: "scene_2", order: 1, narration: "Two" }),
    ]);
    before.finalShort = {
      status: "succeeded",
      assetUrl: "https://cdn.example.com/final.mp4",
      sourceHash: "abc",
      assemblyVersion: "manual-short-concat-v1",
    };
    const after = basePkg([
      baseScene({ id: "scene_2", order: 0, narration: "Two" }),
      baseScene({ id: "scene_1", order: 1 }),
    ]);
    after.finalShort = before.finalShort;
    const next = applyAssetStaleRules(before, after);
    assert.equal(next.finalShort?.status, "stale");
  });

  it("invalidates package finalShort when scene assets go stale", () => {
    const before = basePkg([
      baseScene({
        composedVideo: {
          status: "succeeded",
          assetUrl: "https://cdn.example.com/s1.mp4",
        },
      }),
    ]);
    before.finalShort = {
      status: "succeeded",
      assetUrl: "https://cdn.example.com/final.mp4",
      sceneIds: ["scene_1"],
    };
    const after = basePkg([
      baseScene({
        onScreenText: "NEW",
        composedVideo: before.scenes[0]!.composedVideo,
      }),
    ]);
    after.finalShort = before.finalShort;

    const next = applyAssetStaleRules(before, after);
    assert.equal(next.finalShort?.status, "stale");
  });

  it("keeps an operator-imported still succeeded when assetType becomes video", () => {
    const imported = {
      status: "succeeded" as const,
      provider: "operator_import",
      assetUrl: "https://cdn.example.com/import.png",
    };
    const before = basePkg([
      baseScene({ assetType: "image", render: imported }),
    ]);
    const after = basePkg([
      baseScene({
        assetType: "video",
        motionPrompt: "Glow pulses behind the bottle.",
        render: imported,
      }),
    ]);
    const next = applyAssetStaleRules(before, after);
    assert.equal(next.scenes[0]!.render?.status, "succeeded");
    assert.equal(next.scenes[0]!.render?.assetUrl, imported.assetUrl);
  });

  it("heals a previously stale operator import back to succeeded", () => {
    const imported = {
      status: "stale" as const,
      provider: "operator_import",
      assetUrl: "https://cdn.example.com/import.png",
    };
    const before = basePkg([
      baseScene({ assetType: "video", motionPrompt: "Glow.", render: imported }),
    ]);
    const after = basePkg([
      baseScene({ assetType: "video", motionPrompt: "Glow.", render: imported }),
    ]);
    const next = applyAssetStaleRules(before, after);
    assert.equal(next.scenes[0]!.render?.status, "succeeded");
  });

  it("keeps an operator-imported clip succeeded when motion prompt is filled", () => {
    const importedVideo = {
      status: "succeeded" as const,
      provider: "operator_import",
      assetUrl: "https://cdn.example.com/clip.mp4",
    };
    const before = basePkg([
      baseScene({
        assetType: "video",
        motionPrompt: "",
        video: importedVideo,
      }),
    ]);
    const after = basePkg([
      baseScene({
        assetType: "video",
        motionPrompt: "Slow push-in.",
        video: importedVideo,
      }),
    ]);
    const next = applyAssetStaleRules(before, after);
    assert.equal(next.scenes[0]!.video?.status, "succeeded");
    assert.equal(next.scenes[0]!.video?.assetUrl, importedVideo.assetUrl);
  });
});
