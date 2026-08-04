import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { ImageConfigError } from "./image-provider-config";
import {
  normalizeMediaBaseUrl,
  requireLocalMediaConfig,
  requireMediaStorageConfig,
} from "./media-storage-config";

const keys = ["MM_MEDIA_ROOT", "MM_MEDIA_BASE_URL"] as const;

const original = new Map<string, string | undefined>();

function saveEnv(): void {
  for (const key of keys) {
    original.set(key, process.env[key]);
  }
}

function restoreEnv(): void {
  for (const key of keys) {
    const value = original.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

describe("media-storage-config", () => {
  beforeEach(() => {
    saveEnv();
  });

  afterEach(() => {
    restoreEnv();
  });

  it("requires local root and base URL", () => {
    delete process.env.MM_MEDIA_ROOT;
    delete process.env.MM_MEDIA_BASE_URL;
    assert.throws(
      () => requireMediaStorageConfig(),
      (err: unknown) =>
        err instanceof ImageConfigError &&
        err.code === "local_media_not_configured"
    );
  });

  it("requireLocalMediaConfig reads root and base URL", () => {
    process.env.MM_MEDIA_ROOT = "D:/MarketMonthMedia";
    process.env.MM_MEDIA_BASE_URL = "http://localhost:3500/api/media/";
    const config = requireLocalMediaConfig();
    assert.equal(config.root, "D:/MarketMonthMedia");
    assert.equal(config.baseUrl, "http://localhost:3500/api/media");
  });

  it("normalizeMediaBaseUrl strips trailing slashes", () => {
    assert.equal(
      normalizeMediaBaseUrl("http://localhost:3500/api/media///"),
      "http://localhost:3500/api/media"
    );
  });
});
