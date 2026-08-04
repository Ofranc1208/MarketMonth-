import assert from "node:assert/strict";
import { mkdtempSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  deleteLocalMediaFile,
  LocalMediaStorageError,
  resolveLocalMediaAbsolutePath,
  uploadBytesToLocalMedia,
} from "./local-media-storage";
import {
  parseBytesRange,
  serveLocalMedia,
} from "./serve-local-media";

const dirs: string[] = [];

function tempRoot(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "mm-local-media-"));
  dirs.push(dir);
  return dir;
}

const baseUrl = "http://localhost:3500/api/media";

afterEach(() => {
  // Leave OS tmp cleanup to the OS; do not touch D:\MarketMonthMedia.
});

describe("local-media-storage", () => {
  it("uploads under a temp root and returns local URL + assetRef", async () => {
    const root = tempRoot();
    const bytes = Buffer.from("fake-jpeg-bytes");
    const stored = await uploadBytesToLocalMedia(
      {
        folder: "marketmonth/atoms/atom_test/youtube-short/scenes/sm_1/still",
        fileName: "still-1.jpg",
        bytes,
        mimeType: "image/jpeg",
      },
      { root, baseUrl }
    );

    assert.equal(stored.storageProvider, "local");
    assert.equal(stored.mimeType, "image/jpeg");
    assert.equal(stored.bytes, bytes.length);
    assert.match(stored.assetRef, /^localmedia:\/\//);
    assert.equal(
      stored.assetUrl,
      `${baseUrl}/${stored.storageFileId
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`
    );
    const abs = resolveLocalMediaAbsolutePath(stored.storageFileId, {
      root,
      baseUrl,
    });
    assert.ok(abs.startsWith(path.resolve(root)));
    assert.ok(existsSync(abs));
  });

  it("deletes an uploaded file and treats missing as ok", async () => {
    const root = tempRoot();
    const stored = await uploadBytesToLocalMedia(
      {
        folder: "atoms/a/voice",
        fileName: "voice.wav",
        bytes: Buffer.from("RIFF....WAVE"),
        mimeType: "audio/wav",
      },
      { root, baseUrl }
    );
    const first = await deleteLocalMediaFile(stored.storageFileId, {
      root,
      baseUrl,
    });
    assert.equal(first.ok, true);
    assert.equal(
      existsSync(
        resolveLocalMediaAbsolutePath(stored.storageFileId, { root, baseUrl })
      ),
      false
    );
    const second = await deleteLocalMediaFile(stored.storageFileId, {
      root,
      baseUrl,
    });
    assert.equal(second.ok, true);
  });

  it("rejects path traversal on resolve", () => {
    const root = tempRoot();
    assert.throws(
      () =>
        resolveLocalMediaAbsolutePath("../outside.txt", { root, baseUrl }),
      (err: unknown) =>
        err instanceof LocalMediaStorageError &&
        err.code === "invalid_media_path"
    );
    assert.throws(
      () =>
        resolveLocalMediaAbsolutePath("foo/../../outside.txt", {
          root,
          baseUrl,
        }),
      LocalMediaStorageError
    );
  });

  it("rejects absolute paths and paths outside the media root", () => {
    const root = tempRoot();
    assert.throws(
      () =>
        resolveLocalMediaAbsolutePath("C:/Windows/notepad.exe", {
          root,
          baseUrl,
        }),
      LocalMediaStorageError
    );
    assert.throws(
      () =>
        resolveLocalMediaAbsolutePath("/etc/passwd", { root, baseUrl }),
      LocalMediaStorageError
    );
  });

  it("uses collision-safe names instead of overwriting", async () => {
    const root = tempRoot();
    const folder = "atoms/a/video";
    const first = await uploadBytesToLocalMedia(
      {
        folder,
        fileName: "clip.mp4",
        bytes: Buffer.from("one"),
        mimeType: "video/mp4",
      },
      { root, baseUrl }
    );
    const second = await uploadBytesToLocalMedia(
      {
        folder,
        fileName: "clip.mp4",
        bytes: Buffer.from("two"),
        mimeType: "video/mp4",
      },
      { root, baseUrl }
    );
    assert.notEqual(first.storageFileId, second.storageFileId);
    const absDir = path.join(root, ...folder.split("/"));
    const files = readdirSync(absDir);
    assert.equal(files.length, 2);
    assert.ok(files.every((f) => f.endsWith(".mp4")));
  });

  it("rejects unsupported MIME types", async () => {
    const root = tempRoot();
    await assert.rejects(
      () =>
        uploadBytesToLocalMedia(
          {
            folder: "atoms/a",
            fileName: "x.gif",
            bytes: Buffer.from("gif"),
            mimeType: "image/gif",
          },
          { root, baseUrl }
        ),
      (err: unknown) =>
        err instanceof LocalMediaStorageError &&
        err.code === "unsupported_media_mime_type"
    );
  });
});

describe("serve-local-media", () => {
  it("GET returns the complete file with Content-Type and Content-Length", async () => {
    const root = tempRoot();
    const payload = Buffer.from("png-bytes-here");
    const stored = await uploadBytesToLocalMedia(
      {
        folder: "atoms/a/still",
        fileName: "frame.png",
        bytes: payload,
        mimeType: "image/png",
      },
      { root, baseUrl }
    );
    const res = serveLocalMedia({
      pathSegments: stored.storageFileId.split("/"),
      method: "GET",
      deps: { root, baseUrl },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.equal(res.headers.get("content-length"), String(payload.length));
    assert.equal(res.headers.get("accept-ranges"), "bytes");
    const body = Buffer.from(await res.arrayBuffer());
    assert.deepEqual(body, payload);
  });

  it("HEAD returns headers without a body", async () => {
    const root = tempRoot();
    const stored = await uploadBytesToLocalMedia(
      {
        folder: "atoms/a/still",
        fileName: "frame.png",
        bytes: Buffer.from("abc"),
        mimeType: "image/png",
      },
      { root, baseUrl }
    );
    const res = serveLocalMedia({
      pathSegments: stored.storageFileId.split("/"),
      method: "HEAD",
      deps: { root, baseUrl },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-length"), "3");
    assert.equal(res.body, null);
  });

  it("supports a valid Range request with 206", async () => {
    const root = tempRoot();
    const payload = Buffer.from("0123456789");
    const stored = await uploadBytesToLocalMedia(
      {
        folder: "atoms/a/video",
        fileName: "clip.mp4",
        bytes: payload,
        mimeType: "video/mp4",
      },
      { root, baseUrl }
    );
    const res = serveLocalMedia({
      pathSegments: stored.storageFileId.split("/"),
      method: "GET",
      rangeHeader: "bytes=2-5",
      deps: { root, baseUrl },
    });
    assert.equal(res.status, 206);
    assert.equal(res.headers.get("content-range"), "bytes 2-5/10");
    assert.equal(res.headers.get("content-length"), "4");
    const body = Buffer.from(await res.arrayBuffer());
    assert.deepEqual(body, Buffer.from("2345"));
  });

  it("returns 416 for invalid Range and unsatisfiable Range", async () => {
    const root = tempRoot();
    const stored = await uploadBytesToLocalMedia(
      {
        folder: "atoms/a/video",
        fileName: "clip.mp4",
        bytes: Buffer.from("0123456789"),
        mimeType: "video/mp4",
      },
      { root, baseUrl }
    );
    const invalid = serveLocalMedia({
      pathSegments: stored.storageFileId.split("/"),
      method: "GET",
      rangeHeader: "bytes=abc-def",
      deps: { root, baseUrl },
    });
    assert.equal(invalid.status, 416);

    const unsat = serveLocalMedia({
      pathSegments: stored.storageFileId.split("/"),
      method: "GET",
      rangeHeader: "bytes=50-60",
      deps: { root, baseUrl },
    });
    assert.equal(unsat.status, 416);
    assert.equal(unsat.headers.get("content-range"), "bytes */10");
  });

  it("returns 404 for missing files and traversal attempts", () => {
    const root = tempRoot();
    const missing = serveLocalMedia({
      pathSegments: ["atoms", "missing.mp4"],
      method: "GET",
      deps: { root, baseUrl },
    });
    assert.equal(missing.status, 404);

    const traversal = serveLocalMedia({
      pathSegments: ["..", "outside.mp4"],
      method: "GET",
      deps: { root, baseUrl },
    });
    assert.equal(traversal.status, 404);
  });

  it("parseBytesRange covers suffix and open-ended forms", () => {
    assert.deepEqual(parseBytesRange("bytes=-3", 10), {
      kind: "ok",
      start: 7,
      end: 9,
    });
    assert.deepEqual(parseBytesRange("bytes=4-", 10), {
      kind: "ok",
      start: 4,
      end: 9,
    });
    assert.equal(parseBytesRange(null, 10).kind, "none");
  });
});
