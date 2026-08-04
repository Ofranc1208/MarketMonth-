import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import type { GenericRenderRequest } from "../contracts";
import {
  deleteFinalShort,
  uploadFinalShort,
} from "./store-final-short";
import {
  buildMediaObjectPath,
  uploadGeneratedImage,
} from "./store-generated-image";
import {
  deleteSceneComposedVideo,
  uploadSceneComposedVideo,
} from "./store-scene-composed-video";
import {
  deleteSceneVideo,
  uploadSceneVideo,
} from "./store-scene-video";
import {
  deleteSceneVoice,
  uploadSceneVoice,
} from "./store-scene-voice";

const baseUrl = "http://localhost:3500/api/media";

function tempDeps() {
  const root = mkdtempSync(path.join(tmpdir(), "mm-store-media-"));
  return { root, baseUrl };
}

function assertLocalAsset(asset: {
  assetRef: string;
  assetUrl: string;
  storageProvider: string;
  storageFileId: string;
  mimeType: string;
  bytes: number;
}) {
  assert.equal(asset.storageProvider, "local");
  assert.match(asset.assetRef, /^localmedia:\/\//);
  assert.equal(
    asset.assetUrl,
    `${baseUrl}/${asset.storageFileId
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`
  );
  assert.ok(asset.bytes > 0);
  assert.ok(asset.mimeType.length > 0);
}

describe("store-local-media adapters", () => {
  it("uploads a still under scenes/{sceneId}/", async () => {
    const deps = tempDeps();
    const request: GenericRenderRequest = {
      requestId: "req_still_abcdef",
      mediaKind: "image",
      prompt: "test still",
      aspectRatio: "9:16",
      promptHash: "hashabcdefghij",
      requestedAt: new Date().toISOString(),
      source: {
        atomId: "atom_still",
        sceneId: "sm_1",
        channel: "youtube-short",
        formatId: "youtube-short",
        revision: 1,
      },
    };

    const pathInfo = buildMediaObjectPath(request);
    assert.equal(
      pathInfo.folder,
      "atoms/atom_still/youtube-short/scenes/sm_1"
    );

    const stored = await uploadGeneratedImage(
      request,
      {
        bytes: Buffer.from("png-bytes"),
        mimeType: "image/png",
        width: 10,
        height: 20,
        model: "stub",
        provider: "test",
        durationMs: 1,
      },
      deps
    );
    assertLocalAsset(stored);
    assert.match(
      stored.storageFileId,
      /^atoms\/atom_still\/youtube-short\/scenes\/sm_1\//
    );
    assert.ok(
      existsSync(path.resolve(deps.root, ...stored.storageFileId.split("/")))
    );
  });

  it("uploads and deletes scene voice under /voice/", async () => {
    const deps = tempDeps();
    const stored = await uploadSceneVoice({
      atomId: "atom_v",
      sceneId: "sm_v",
      bytes: Buffer.from("RIFF....WAVE"),
      mimeType: "audio/wav",
      deps,
    });
    assertLocalAsset(stored);
    assert.match(stored.storageFileId, /\/voice\//);
    const del = await deleteSceneVoice(stored.storageFileId, deps);
    assert.equal(del.ok, true);
    assert.equal(
      existsSync(path.resolve(deps.root, ...stored.storageFileId.split("/"))),
      false
    );
  });

  it("uploads and deletes scene video under /video/", async () => {
    const deps = tempDeps();
    const stored = await uploadSceneVideo({
      atomId: "atom_vid",
      sceneId: "sm_vid",
      bytes: Buffer.from("ftypisom"),
      mimeType: "video/mp4",
      deps,
    });
    assertLocalAsset(stored);
    assert.match(stored.storageFileId, /\/video\//);
    const del = await deleteSceneVideo(stored.storageFileId, deps);
    assert.equal(del.ok, true);
  });

  it("uploads and deletes composed video under /composed/", async () => {
    const deps = tempDeps();
    const stored = await uploadSceneComposedVideo({
      atomId: "atom_c",
      sceneId: "sm_c",
      bytes: Buffer.from("composed-mp4"),
      mimeType: "video/mp4",
      deps,
    });
    assertLocalAsset(stored);
    assert.match(stored.storageFileId, /\/composed\//);
    const del = await deleteSceneComposedVideo(stored.storageFileId, deps);
    assert.equal(del.ok, true);
  });

  it("uploads and deletes final short under /final/", async () => {
    const deps = tempDeps();
    const stored = await uploadFinalShort({
      atomId: "atom_f",
      bytes: Buffer.from("final-mp4"),
      mimeType: "video/mp4",
      deps,
    });
    assertLocalAsset(stored);
    assert.match(
      stored.storageFileId,
      /^atoms\/atom_f\/youtube-short\/final\//
    );
    const del = await deleteFinalShort(stored.storageFileId, deps);
    assert.equal(del.ok, true);
  });
});
