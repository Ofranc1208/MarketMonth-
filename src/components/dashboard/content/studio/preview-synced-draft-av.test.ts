import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  shouldKeepVideoFrozen,
  shouldPauseAudioOnVideoPause,
} from "./preview-synced-draft-av";

describe("synced draft A/V hold policy (compose parity)", () => {
  it("does not pause audio when motion has ended (hold last frame)", () => {
    assert.equal(shouldPauseAudioOnVideoPause(true), false);
  });

  it("still pauses audio on a mid-clip video pause", () => {
    assert.equal(shouldPauseAudioOnVideoPause(false), true);
  });

  it("keeps video frozen when audio seeks past motion duration", () => {
    assert.equal(shouldKeepVideoFrozen(10, 8, false), true);
    assert.equal(shouldKeepVideoFrozen(8, 8, false), true);
    assert.equal(shouldKeepVideoFrozen(7.9, 8, false), false);
  });

  it("keeps video frozen when the video element has ended", () => {
    assert.equal(shouldKeepVideoFrozen(3, 8, true), true);
  });
});
