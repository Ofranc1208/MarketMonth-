import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { clampH3Seconds, framesForH3, normalizeH3Duration } from "./duration";

describe("H3 duration", () => {
  it("clamps below 5s up to 5", () => {
    assert.equal(clampH3Seconds(4), 5);
    assert.equal(clampH3Seconds(0), 5);
  });

  it("clamps above 15s down to 15", () => {
    assert.equal(clampH3Seconds(20), 15);
  });

  it("rounds a 7.29s voice to 7 then clamps stays 7, frames follow 17n+5", () => {
    assert.equal(clampH3Seconds(7.29), 7);
    const frames = framesForH3(7.29);
    assert.equal((frames - 5) % 17, 0);
    assert.ok(frames >= 7 * 24);
  });

  it("8s maps to an exact 17n+5 frame count", () => {
    assert.equal(framesForH3(8), 192);
    const plan = normalizeH3Duration(8);
    assert.equal(plan.requestedSeconds, 8);
    assert.equal(plan.frames, 192);
  });
});
