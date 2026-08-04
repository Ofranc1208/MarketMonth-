import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  downloadMediaUrl,
  downloadMediaUrlToFile,
  isTransientMediaDownloadFailure,
  MediaDownloadError,
  resolveManagedMediaPath,
} from "./download-media-url";
import { uploadBytesToLocalMedia } from "./local-media-storage";

function jsonResponse(
  status: number,
  body: string,
  headers: Record<string, string> = {}
): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain", ...headers },
  });
}

describe("downloadMediaUrl", () => {
  it("retries 429 then succeeds", async () => {
    let calls = 0;
    const result = await downloadMediaUrl(
      "https://cdn.example.com/demo/a.mp4",
      "visual",
      {
        sleep: async () => {},
        fetchImpl: (async () => {
          calls += 1;
          if (calls === 1) {
            return jsonResponse(429, "slow down", {
              "retry-after": "0",
              "x-request-id": "req-429",
            });
          }
          return new Response(Buffer.from("mp4-bytes"), {
            status: 200,
            headers: { "content-type": "video/mp4" },
          });
        }) as typeof fetch,
      }
    );
    assert.equal(calls, 2);
    assert.equal(result.mimeType, "video/mp4");
    assert.equal(result.bytes.toString("utf8"), "mp4-bytes");
  });

  it("does not retry 403 and attributes role/host/status/request-id", async () => {
    let calls = 0;
    await assert.rejects(
      downloadMediaUrl("https://cdn.example.com/demo/voice.wav", "audio", {
        sleep: async () => {},
        fetchImpl: (async () => {
          calls += 1;
          return jsonResponse(403, "Forbidden by plan", {
            "x-request-id": "ik-abc",
          });
        }) as typeof fetch,
      }),
      (err: unknown) => {
        assert.ok(err instanceof MediaDownloadError);
        assert.equal(err.role, "audio");
        assert.equal(err.status, 403);
        assert.equal(err.host, "cdn.example.com");
        assert.equal(err.requestId, "ik-abc");
        assert.match(err.message, /Download failed for audio \(403\) from cdn\.example\.com/);
        assert.match(err.message, /request-id=ik-abc/);
        assert.match(err.message, /Forbidden by plan/);
        return true;
      }
    );
    assert.equal(calls, 1);
  });

  it("does not retry 404", async () => {
    let calls = 0;
    await assert.rejects(
      downloadMediaUrl("https://cdn.example.com/missing.mp4", "clip", {
        sleep: async () => {},
        fetchImpl: (async () => {
          calls += 1;
          return jsonResponse(404, "gone");
        }) as typeof fetch,
      }),
      /Download failed for clip \(404\)/
    );
    assert.equal(calls, 1);
  });

  it("gives up after three attempts on persistent 503", async () => {
    let calls = 0;
    await assert.rejects(
      downloadMediaUrl("https://cdn.example.com/x.bin", "still", {
        sleep: async () => {},
        fetchImpl: (async () => {
          calls += 1;
          return jsonResponse(503, "unavailable");
        }) as typeof fetch,
      }),
      /Download failed for still \(503\)/
    );
    assert.equal(calls, 3);
  });

  it("rejects empty body without retry", async () => {
    let calls = 0;
    await assert.rejects(
      downloadMediaUrl("https://cdn.example.com/empty.bin", "visual", {
        sleep: async () => {},
        fetchImpl: (async () => {
          calls += 1;
          return new Response(Buffer.alloc(0), { status: 200 });
        }) as typeof fetch,
      }),
      /empty body/
    );
    assert.equal(calls, 1);
  });

  it("writes bytes to disk via downloadMediaUrlToFile", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mm-dl-"));
    const dest = path.join(dir, "out.bin");
    try {
      await downloadMediaUrlToFile(
        "https://cdn.example.com/a.bin",
        dest,
        "clip",
        {
          fetchImpl: (async () =>
            new Response(Buffer.from("hello"), {
              status: 200,
              headers: { "content-type": "video/mp4" },
            })) as typeof fetch,
        }
      );
      assert.equal(readFileSync(dest, "utf8"), "hello");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("classifies transient vs terminal failures", () => {
    assert.equal(
      isTransientMediaDownloadFailure(
        new MediaDownloadError({
          role: "visual",
          host: "h",
          status: 503,
          code: "http",
        })
      ),
      true
    );
    assert.equal(
      isTransientMediaDownloadFailure(
        new MediaDownloadError({
          role: "visual",
          host: "h",
          status: 403,
          code: "http",
        })
      ),
      false
    );
    assert.equal(
      isTransientMediaDownloadFailure(
        new MediaDownloadError({
          role: "audio",
          host: "h",
          code: "network",
          detail: "fetch failed",
        })
      ),
      true
    );
  });

  it("resolves managed localmedia:// and /api/media URLs to absolute paths", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "mm-managed-"));
    const baseUrl = "http://localhost:3500/api/media";
    const localMedia = { root, baseUrl };
    try {
      const stored = await uploadBytesToLocalMedia(
        {
          folder: "atoms/a/youtube-short/scenes/s1/video",
          fileName: "clip.mp4",
          bytes: Buffer.from("local-mp4"),
          mimeType: "video/mp4",
        },
        localMedia
      );
      const fromRef = resolveManagedMediaPath(stored.assetRef, { localMedia });
      const fromUrl = resolveManagedMediaPath(stored.assetUrl, { localMedia });
      assert.ok(fromRef);
      assert.equal(fromRef, fromUrl);
      assert.ok(fromRef.startsWith(path.resolve(root)));

      const viaDownload = await downloadMediaUrl(stored.assetUrl, "visual", {
        localMedia,
        fetchImpl: (async () => {
          throw new Error("must not fetch managed local media");
        }) as typeof fetch,
      });
      assert.equal(viaDownload.bytes.toString("utf8"), "local-mp4");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps HTTP download for external URLs", async () => {
    let calls = 0;
    const result = await downloadMediaUrl(
      "https://cdn.example.com/external.mp4",
      "visual",
      {
        fetchImpl: (async () => {
          calls += 1;
          return new Response(Buffer.from("remote"), {
            status: 200,
            headers: { "content-type": "video/mp4" },
          });
        }) as typeof fetch,
      }
    );
    assert.equal(calls, 1);
    assert.equal(result.bytes.toString("utf8"), "remote");
    assert.equal(
      resolveManagedMediaPath("https://cdn.example.com/external.mp4"),
      null
    );
  });

  it("does not treat arbitrary local filesystem paths as managed media", () => {
    const root = mkdtempSync(path.join(tmpdir(), "mm-arb-"));
    try {
      const outside = path.join(root, "secret.bin");
      writeFileSync(outside, "nope");
      assert.equal(
        resolveManagedMediaPath(outside, {
          localMedia: { root, baseUrl: "http://localhost:3500/api/media" },
        }),
        null
      );
      assert.equal(
        resolveManagedMediaPath("file:///C:/Windows/System32/drivers/etc/hosts", {
          localMedia: { root, baseUrl: "http://localhost:3500/api/media" },
        }),
        null
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
