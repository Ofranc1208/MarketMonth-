import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEFAULT_EMPTY_SCENE_SECONDS,
  effectiveSceneDuration,
} from "./effective-scene-duration";

describe("effectiveSceneDuration", () => {
  it("prefers voice over scene.durationSeconds", () => {
    assert.equal(
      effectiveSceneDuration({
        voice: { durationSeconds: 12.69 },
        durationSeconds: 5,
      }),
      12.69
    );
  });

  it("falls back to scene.durationSeconds then default", () => {
    assert.equal(
      effectiveSceneDuration({ durationSeconds: 7 }),
      7
    );
    assert.equal(effectiveSceneDuration({}), DEFAULT_EMPTY_SCENE_SECONDS);
    assert.equal(
      effectiveSceneDuration({ voice: { durationSeconds: 0 }, durationSeconds: -1 }),
      DEFAULT_EMPTY_SCENE_SECONDS
    );
  });
});
