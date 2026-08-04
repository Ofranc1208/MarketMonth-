import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_EMPTY_SCENE_SECONDS } from "@/brain/content-studio";

import {
  formatPreviewClock,
  resolveOverlayDurationSeconds,
} from "./resolve-overlay-duration";

describe("resolveOverlayDurationSeconds", () => {
  it("prefers voice duration (same helper as storyboard clocks)", () => {
    assert.equal(
      resolveOverlayDurationSeconds({
        durationSeconds: 5,
        voice: { durationSeconds: 8.38 },
      }),
      8.38
    );
  });

  it("falls back to scene duration then default 5 (not 6)", () => {
    assert.equal(
      resolveOverlayDurationSeconds({ durationSeconds: 7 }),
      7
    );
    assert.equal(resolveOverlayDurationSeconds({}), DEFAULT_EMPTY_SCENE_SECONDS);
    assert.equal(resolveOverlayDurationSeconds(null), DEFAULT_EMPTY_SCENE_SECONDS);
  });

  it("formats preview clock", () => {
    assert.equal(formatPreviewClock(8.38), "0:08");
    assert.equal(formatPreviewClock(65), "1:05");
  });
});
