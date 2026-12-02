import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createH3Engine } from "./engine";

describe("H3 engine stub gate", () => {
  it("healthCheck and submit stub when MM_VIDEO_RENDER is not live", async () => {
    const prevRender = process.env.MM_VIDEO_RENDER;
    delete process.env.MM_VIDEO_RENDER;
    const engine = createH3Engine({
      fetchImpl: async () => {
        throw new Error("must not reach ComfyUI when not live");
      },
      getPodStatus: async () => {
        throw new Error("must not probe RunPod when not live");
      },
    });
    try {
      const health = await engine.healthCheck();
      assert.equal(health.ok, true);
      const submitted = await engine.submit({
        prompt: "parallax on the still",
        imageBytes: Buffer.from("still"),
        imageMimeType: "image/png",
        atomId: "a",
        sceneId: "s",
      });
      assert.equal(submitted.kind, "completed");
      if (submitted.kind !== "completed") throw new Error("expected stub");
      assert.equal(submitted.media.status, "stubbed");
      assert.equal(submitted.media.provider, "runpod-comfy");
    } finally {
      if (prevRender === undefined) delete process.env.MM_VIDEO_RENDER;
      else process.env.MM_VIDEO_RENDER = prevRender;
    }
  });
});
