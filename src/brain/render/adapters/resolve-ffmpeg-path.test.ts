import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
  findFfmpegOnSystemPath,
  resolveFfmpegPath,
  resolveFfmpegStaticPath,
} from "./resolve-ffmpeg-path";

describe("resolveFfmpegPath", () => {
  it("resolves a candidate without throwing and records diagnostics", () => {
    const prev = process.env.MM_FFMPEG_PATH;
    delete process.env.MM_FFMPEG_PATH;
    try {
      const result = resolveFfmpegPath();
      assert.ok(result.candidates.length >= 2);
      for (const c of result.candidates) {
        assert.ok(c.platform);
        assert.ok(c.cwd);
        assert.equal(typeof c.existsOnDisk, "boolean");
      }
      if (result.ok) {
        assert.ok(result.path.length > 0);
        assert.ok(existsSync(result.path));
        assert.ok(
          result.source === "ffmpeg-static" ||
            result.source === "env" ||
            result.source === "path"
        );
      } else {
        assert.match(result.error, /FFmpeg|ffmpeg-static|MM_FFMPEG_PATH|PATH/i);
        assert.match(result.error, /Tried:/);
      }
    } finally {
      if (prev === undefined) delete process.env.MM_FFMPEG_PATH;
      else process.env.MM_FFMPEG_PATH = prev;
    }
  });

  it("skips a stale MM_FFMPEG_PATH and falls through to later candidates", () => {
    const prev = process.env.MM_FFMPEG_PATH;
    process.env.MM_FFMPEG_PATH =
      process.platform === "win32"
        ? "C:\\this\\path\\does\\not\\exist\\ffmpeg.exe"
        : "/this/path/does/not/exist/ffmpeg";
    try {
      const result = resolveFfmpegPath();
      const env = result.candidates.find((c) => c.source === "env");
      assert.ok(env);
      assert.equal(env!.existsOnDisk, false);
      if (result.ok) {
        assert.notEqual(result.source, "env");
        assert.ok(existsSync(result.path));
      }
    } finally {
      if (prev === undefined) delete process.env.MM_FFMPEG_PATH;
      else process.env.MM_FFMPEG_PATH = prev;
    }
  });

  it("repairs dotenv-corrupted Windows paths that contain a newline", () => {
    const prev = process.env.MM_FFMPEG_PATH;
    const staticPath = resolveFfmpegStaticPath();
    if (!staticPath || !existsSync(staticPath)) return;
    // Simulate dotenv turning `\node_modules` into newline + `ode_modules`.
    process.env.MM_FFMPEG_PATH = staticPath.replace(
      "node_modules",
      "\node_modules"
    );
    try {
      const result = resolveFfmpegPath();
      assert.equal(result.ok, true);
      if (result.ok) {
        assert.ok(existsSync(result.path));
        assert.equal(
          path.normalize(result.path).toLowerCase(),
          path.normalize(staticPath).toLowerCase()
        );
      }
    } finally {
      if (prev === undefined) delete process.env.MM_FFMPEG_PATH;
      else process.env.MM_FFMPEG_PATH = prev;
    }
  });
});

describe("findFfmpegOnSystemPath", () => {
  it("returns null for empty PATH", () => {
    assert.equal(findFfmpegOnSystemPath(""), null);
    assert.equal(findFfmpegOnSystemPath(undefined), null);
  });
});

describe("resolveFfmpegStaticPath", () => {
  it("finds the package binary via cwd fallback when present", () => {
    const resolved = resolveFfmpegStaticPath();
    if (!resolved) return;
    assert.ok(existsSync(resolved), `expected binary on disk: ${resolved}`);
    assert.match(resolved, /ffmpeg(\.exe)?$/i);
  });
});
