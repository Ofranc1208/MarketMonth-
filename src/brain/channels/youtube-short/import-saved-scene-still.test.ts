import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ContentAtom } from "@/brain/atom";
import type {
  ContentProductionBundle,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";

import { importYouTubeShortSavedSceneStill } from "./import-saved-scene-still";
import { OPERATOR_STILL_PROVIDER } from "./scene-render-state";
import { OPERATOR_VIDEO_PROVIDER } from "./scene-video-state";
import type { ResolveLockedShortSceneResult } from "./resolve-locked-short-scene";

function tinyPortraitPng(): Buffer {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAACCAYAAACZgbYnAAAAEklEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64"
  );
}

function tinyLandscapePng(): Buffer {
  const buf = Buffer.from(tinyPortraitPng());
  buf.writeUInt32BE(2, 16);
  buf.writeUInt32BE(1, 20);
  return buf;
}

function shortPkg(): YouTubeShortFormatPackage {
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
    scenes: [
      {
        id: "scene_1",
        order: 0,
        durationSeconds: 8,
        narration: "Same mineral. Different price.",
        visualPrompt: "",
        assetType: "video",
        motionPrompt: "Slow push-in. Hold all on-plate text.",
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
  };
}

function bundleOf(pkg: YouTubeShortFormatPackage): ContentProductionBundle {
  return {
    atomId: "atom_1",
    atomRevision: 1,
    buildKey: "bk_1",
    companyId: "co_1",
    packages: [pkg],
    createdAt: "2026-08-17T00:00:00.000Z",
    updatedAt: "2026-08-17T00:00:00.000Z",
  };
}

function okResolve(
  pkg: YouTubeShortFormatPackage
): () => Promise<ResolveLockedShortSceneResult> {
  const bundle = bundleOf(pkg);
  return async () => ({
    ok: true,
    resolved: {
      atomId: "atom_1",
      sceneId: "scene_1",
      companyId: "co_1",
      atom: { atom_id: "atom_1" } as ContentAtom,
      atomRevision: 1,
      bundle,
      shortPkg: pkg,
      scene: pkg.scenes[0]!,
    },
  });
}

describe("importYouTubeShortSavedSceneStill", () => {
  it("stores a portrait PNG as operator_import and persists render", async () => {
    const pkg = shortPkg();
    const bytes = tinyPortraitPng();
    let uploaded = false;
    const outcome = await importYouTubeShortSavedSceneStill(
      {
        atomId: "atom_1",
        sceneId: "scene_1",
        bytes,
        mimeType: "image/png",
      },
      {
        resolve: okResolve(pkg),
        upload: async (input) => {
          uploaded = true;
          assert.match(input.folder, /atoms\/atom_1\/youtube-short\/scenes\/scene_1/);
          assert.match(input.fileName, /^import-[a-f0-9]+\.png$/);
          assert.equal(input.mimeType, "image/png");
          return {
            assetUrl: "/api/media/atoms/atom_1/youtube-short/scenes/scene_1/import.png",
            assetRef: "localmedia://import.png",
            mimeType: "image/png",
            storageProvider: "local",
            storageFileId: "import.png",
            bytes: input.bytes.length,
          };
        },
        persist: async (bundle, short, sceneId, render) => {
          assert.equal(sceneId, "scene_1");
          assert.equal(render.provider, OPERATOR_STILL_PROVIDER);
          assert.equal(render.status, "succeeded");
          assert.equal(render.width, 1);
          assert.equal(render.height, 2);
          return { bundle, shortPkg: short };
        },
      }
    );
    assert.equal(outcome.ok, true);
    assert.equal(uploaded, true);
    if (!outcome.ok) return;
    assert.equal(outcome.render.provider, OPERATOR_STILL_PROVIDER);
    assert.equal(outcome.message, "Image uploaded");
  });

  it("rejects landscape stills", async () => {
    const outcome = await importYouTubeShortSavedSceneStill(
      {
        atomId: "atom_1",
        sceneId: "scene_1",
        bytes: tinyLandscapePng(),
        mimeType: "image/png",
      },
      { resolve: okResolve(shortPkg()) }
    );
    assert.equal(outcome.ok, false);
    if (outcome.ok) return;
    assert.equal(outcome.code, "short_import.invalid_dimensions");
    assert.match(outcome.error, /vertical|portrait/i);
  });

  it("rejects WebP", async () => {
    const outcome = await importYouTubeShortSavedSceneStill(
      {
        atomId: "atom_1",
        sceneId: "scene_1",
        bytes: tinyPortraitPng(),
        mimeType: "image/webp",
      },
      { resolve: okResolve(shortPkg()) }
    );
    assert.equal(outcome.ok, false);
    if (outcome.ok) return;
    assert.equal(outcome.code, "short_import.unsupported_mime");
  });

  it("stores a portrait MP4 as operator_import still + motion in one persist", async () => {
    const pkg = shortPkg();
    const bytes = Buffer.from("ftypisomfake-mp4-bytes");
    bytes.write("ftyp", 4, "ascii");
    let stillUploaded = false;
    let clipUploaded = false;
    let persistedTogether = false;
    const outcome = await importYouTubeShortSavedSceneStill(
      {
        atomId: "atom_1",
        sceneId: "scene_1",
        bytes,
        mimeType: "video/mp4",
      },
      {
        resolve: okResolve(pkg),
        probeVideo: async () => ({
          ok: true,
          durationSeconds: 6.2,
          width: 1080,
          height: 1920,
          hasVideo: true,
          hasAudio: false,
          probeSource: "ffprobe-json",
        }),
        extractFirstFrame: async () => tinyPortraitPng(),
        upload: async (input) => {
          stillUploaded = true;
          assert.match(input.fileName, /^import-[a-f0-9]+\.png$/);
          assert.equal(input.mimeType, "image/png");
          return {
            assetUrl: "https://cdn.example.com/frame.png",
            assetRef: "localmedia://frame.png",
            mimeType: "image/png",
            storageProvider: "local",
            storageFileId: "frame.png",
            bytes: input.bytes.length,
          };
        },
        uploadVideo: async () => {
          clipUploaded = true;
          return {
            assetUrl: "https://cdn.example.com/clip.mp4",
            assetRef: "localmedia://clip.mp4",
            mimeType: "video/mp4",
            storageProvider: "local",
            storageFileId: "clip.mp4",
            bytes: bytes.length,
          };
        },
        persistImportedClip: async (_bundle, short, sceneId, render, video) => {
          persistedTogether = true;
          assert.equal(sceneId, "scene_1");
          assert.equal(render.provider, OPERATOR_STILL_PROVIDER);
          assert.equal(render.status, "succeeded");
          assert.equal(video.provider, OPERATOR_VIDEO_PROVIDER);
          assert.equal(video.status, "succeeded");
          assert.equal(video.sourceImageUrl, render.assetUrl);
          assert.equal(video.assetUrl, "https://cdn.example.com/clip.mp4");
          return { bundle: bundleOf(short), shortPkg: short };
        },
      }
    );
    assert.equal(outcome.ok, true);
    assert.equal(stillUploaded, true);
    assert.equal(clipUploaded, true);
    assert.equal(persistedTogether, true);
    if (!outcome.ok) return;
    assert.equal(outcome.video?.provider, OPERATOR_VIDEO_PROVIDER);
    assert.equal(outcome.message, "Clip uploaded");
  });

  it("rejects a landscape MP4", async () => {
    const outcome = await importYouTubeShortSavedSceneStill(
      {
        atomId: "atom_1",
        sceneId: "scene_1",
        bytes: Buffer.from("not-empty"),
        mimeType: "video/mp4",
      },
      {
        resolve: okResolve(shortPkg()),
        probeVideo: async () => ({
          ok: true,
          durationSeconds: 4,
          width: 1920,
          height: 1080,
          hasVideo: true,
          hasAudio: false,
          probeSource: "ffprobe-json",
        }),
      }
    );
    assert.equal(outcome.ok, false);
    if (outcome.ok) return;
    assert.equal(outcome.code, "short_import.invalid_dimensions");
  });
});
