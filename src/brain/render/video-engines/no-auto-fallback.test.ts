import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { GeneratedVideoMedia } from "../generate-video";
import type {
  ClassifiedFailure,
  ClassifyContext,
  DurationPlan,
  EngineHealth,
  EngineJobState,
  EngineSubmitInput,
  EngineSubmitResult,
  VideoEngine,
} from "./contract";
import { getVideoEngine, setVideoEngineForTests } from "./registry";

function failingEngine(id: VideoEngine["id"], onOther: () => void): VideoEngine {
  return {
    id,
    async healthCheck(): Promise<EngineHealth> {
      return { ok: true, runtime: { engine: id } };
    },
    normalizeDuration(targetSeconds: number): DurationPlan {
      return { requestedSeconds: targetSeconds || 8 };
    },
    async submit(_input: EngineSubmitInput): Promise<EngineSubmitResult> {
      throw new Error(`${id} failed on purpose`);
    },
    async getStatus(_jobId: string): Promise<EngineJobState> {
      onOther();
      return { state: "unknown" };
    },
    async getResult(_jobId: string): Promise<GeneratedVideoMedia> {
      onOther();
      throw new Error("not used");
    },
    classifyError(err: unknown, _ctx: ClassifyContext): ClassifiedFailure {
      return {
        status: 502,
        code: "short_video.comfy_failed",
        message: err instanceof Error ? err.message : "fail",
        retryable: true,
        providerReason: "fail",
      };
    },
  };
}

describe("no automatic engine fallback", () => {
  it("a failing H3 engine never invokes Veo", async () => {
    let veoTouched = false;
    const restoreH3 = setVideoEngineForTests(
      "runpod-comfy",
      failingEngine("runpod-comfy", () => {
        veoTouched = true;
      })
    );
    const restoreVeo = setVideoEngineForTests(
      "veo",
      failingEngine("veo", () => {
        veoTouched = true;
      })
    );
    try {
      const h3 = getVideoEngine("runpod-comfy");
      await assert.rejects(
        () =>
          h3.submit({
            prompt: "x",
            imageBytes: Buffer.from("x"),
            imageMimeType: "image/png",
            atomId: "a",
            sceneId: "s",
          }),
        /failed on purpose/
      );
      const veo = getVideoEngine("veo");
      assert.equal(veo.id, "veo");
      assert.equal(veoTouched, false);
    } finally {
      restoreH3();
      restoreVeo();
    }
  });
});
