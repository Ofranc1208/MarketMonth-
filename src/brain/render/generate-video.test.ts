import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  VEO_VIDEO_MODEL_DEFAULT,
  VEO_VIDEO_RESOLUTION_DEFAULT,
  chooseSupportedVeoDuration,
  defaultVideoProviderConfig,
  generateVideo,
  resolveActiveVideoModel,
} from "./generate-video";

describe("generateVideo (Checkpoint D)", () => {
  const prev: Record<string, string | undefined> = {};
  const keys = [
    "MM_VIDEO_RENDER",
    "MM_VIDEO_PROVIDER",
    "MM_VIDEO_MODEL",
    "MM_VIDEO_RESOLUTION",
    "MM_VIDEO_DURATION_SECONDS",
    "GEMINI_API_KEY",
  ] as const;

  afterEach(() => {
    for (const k of keys) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
      delete prev[k];
    }
  });

  function snapEnv() {
    for (const k of keys) {
      if (!(k in prev)) prev[k] = process.env[k];
    }
  }

  it("stubs by default without MM_VIDEO_RENDER=live", async () => {
    snapEnv();
    delete process.env.MM_VIDEO_RENDER;
    delete process.env.MM_VIDEO_PROVIDER;
    const result = await generateVideo(
      {
        prompt: "Gentle camera push-in on the product",
        imageBytes: Buffer.from("fake-png"),
        imageMimeType: "image/png",
      },
      defaultVideoProviderConfig()
    );
    assert.equal(result.status, "stubbed");
    assert.equal(result.asset_ref, "stub://video/scene-motion");
    assert.equal(result.bytes, undefined);
    assert.equal(result.prompt_used, "Gentle camera push-in on the product");
  });

  it("live with provider unset does not silently use Veo", async () => {
    snapEnv();
    process.env.MM_VIDEO_RENDER = "live";
    delete process.env.MM_VIDEO_PROVIDER;
    process.env.GEMINI_API_KEY = "gemini-test-key";
    await assert.rejects(
      () =>
        generateVideo(
          {
            prompt: "Orbit slowly",
            imageBytes: Buffer.from("fake-png"),
            imageMimeType: "image/png",
          },
          defaultVideoProviderConfig(),
          {
            generateVeo: async () => {
              throw new Error("Veo must not run when provider unset");
            },
          }
        ),
      /MM_VIDEO_PROVIDER=veo is required/
    );
  });

  it("live + MM_VIDEO_PROVIDER=veo uses Omni Flash by default", async () => {
    snapEnv();
    process.env.MM_VIDEO_RENDER = "live";
    process.env.MM_VIDEO_PROVIDER = "veo";
    process.env.GEMINI_API_KEY = "gemini-test-key";
    delete process.env.MM_VIDEO_MODEL;
    delete process.env.MM_VIDEO_RESOLUTION;
    const mp4 = Buffer.from("fake-mp4");
    const result = await generateVideo(
      {
        prompt: "Saved visual prompt only.",
        imageBytes: Buffer.from("still-bytes"),
        imageMimeType: "image/jpeg",
      },
      defaultVideoProviderConfig(),
      {
        generateVeo: async (input, deps = {}) => {
          assert.equal(input.prompt, "Saved visual prompt only.");
          assert.ok(input.imageBytes.equals(Buffer.from("still-bytes")));
          assert.equal(input.imageMimeType, "image/jpeg");
          const cfg = deps.config;
          assert.ok(cfg);
          assert.equal(cfg.apiKey, "gemini-test-key");
          assert.equal(cfg.model, VEO_VIDEO_MODEL_DEFAULT);
          assert.equal(cfg.resolution, VEO_VIDEO_RESOLUTION_DEFAULT);
          assert.equal(cfg.aspectRatio, "9:16");
          assert.equal(cfg.generateAudio, undefined);
          return {
            bytes: mp4,
            mimeType: "video/mp4",
            durationSeconds: cfg.durationSeconds,
            model: cfg.model,
            provider: "veo",
            promptUsed: input.prompt.trim(),
            resolution: cfg.resolution,
            aspectRatio: cfg.aspectRatio,
          };
        },
      }
    );
    assert.equal(result.status, "generated");
    assert.equal(result.provider, "veo");
    assert.equal(result.model, VEO_VIDEO_MODEL_DEFAULT);
    assert.equal(result.resolution, "720p");
    assert.equal(result.mimeType, "video/mp4");
    assert.equal(result.prompt_used, "Saved visual prompt only.");
    assert.ok(result.bytes?.equals(mp4));
  });

  it("defaultVideoProviderConfig uses veo only when explicitly set", () => {
    snapEnv();
    process.env.MM_VIDEO_RENDER = "live";
    process.env.MM_VIDEO_PROVIDER = "veo";
    delete process.env.MM_VIDEO_MODEL;
    const cfg = defaultVideoProviderConfig();
    assert.equal(cfg.video_provider, "veo");
    assert.equal(cfg.video_model, VEO_VIDEO_MODEL_DEFAULT);
    assert.equal(cfg.resolution, VEO_VIDEO_RESOLUTION_DEFAULT);
  });

  it("chooseSupportedVeoDuration and voice-aware default config", () => {
    snapEnv();
    delete process.env.MM_VIDEO_DURATION_SECONDS;
    assert.equal(chooseSupportedVeoDuration(3.2), 4);
    assert.equal(chooseSupportedVeoDuration(5.4), 6);
    assert.equal(chooseSupportedVeoDuration(7.1), 8);
    assert.equal(chooseSupportedVeoDuration(12.7), 8);
    assert.equal(
      defaultVideoProviderConfig({ voiceDurationSeconds: 12.69 }).durationSeconds,
      8
    );
    assert.equal(defaultVideoProviderConfig().durationSeconds, 4);
  });

  it("replaces retired Veo model ids with Omni Flash", () => {
    assert.equal(
      resolveActiveVideoModel("veo-3.1-lite-generate-preview"),
      VEO_VIDEO_MODEL_DEFAULT
    );
    assert.equal(
      resolveActiveVideoModel("veo-3.1-fast-generate-preview"),
      "gemini-omni-1.1-flash"
    );
    assert.equal(resolveActiveVideoModel("gemini-omni-1.1-flash"), "gemini-omni-1.1-flash");
    snapEnv();
    process.env.MM_VIDEO_RENDER = "live";
    process.env.MM_VIDEO_PROVIDER = "veo";
    process.env.MM_VIDEO_MODEL = "veo-3.1-lite-generate-preview";
    assert.equal(defaultVideoProviderConfig().video_model, "gemini-omni-1.1-flash");
  });

  it("ignores MM_VIDEO_DURATION_SECONDS outside [4,6,8]", () => {
    snapEnv();
    process.env.MM_VIDEO_DURATION_SECONDS = "5";
    assert.equal(defaultVideoProviderConfig().durationSeconds, 4);
    process.env.MM_VIDEO_DURATION_SECONDS = "8";
    assert.equal(defaultVideoProviderConfig().durationSeconds, 8);
    process.env.MM_VIDEO_DURATION_SECONDS = "6";
    assert.equal(
      defaultVideoProviderConfig({ voiceDurationSeconds: 12 }).durationSeconds,
      6
    );
  });
});
