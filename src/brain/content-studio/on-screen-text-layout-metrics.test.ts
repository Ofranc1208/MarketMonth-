import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  OST_LAYOUT_VERSION,
  computeOnScreenTextMetrics,
  computeOnScreenTextTiming,
  isComposedVideoContentCurrent,
  isComposedVideoVisuallyCurrent,
  ostProvenanceMatches,
  resolveOstAnimationPreset,
} from "@/brain/content-studio/on-screen-text-spec";

describe("on-screen-text-spec", () => {
  it("exposes layout version 8 after slower entrance + longer hold", () => {
    assert.equal(OST_LAYOUT_VERSION, 8);
  });

  it("computes geometry from frame size @1080×1920", () => {
    const m = computeOnScreenTextMetrics(1080, 1920, 4);
    assert.equal(m.marginL, Math.round(1080 * 0.075));
    assert.equal(m.marginR, Math.round(1080 * (1 - 0.075 - 0.575)));
    assert.equal(m.titleTop, Math.round(1920 * 0.12));
    assert.equal(m.titleFont, Math.round(1920 * 0.068));
    assert.equal(m.titleFont, 131);
    assert.equal(m.supportFont, Math.round(1920 * 0.0315));
    assert.ok(m.linePitch > m.titleFont);
  });

  it("staggers four title lines with reference timing constants", () => {
    const t = computeOnScreenTextTiming(8.38, 4);
    assert.equal(t.animate, true);
    assert.deepEqual(t.lineStartMs, [100, 213, 326, 439]);
    assert.equal(t.entranceEndMs, 789);
    assert.equal(t.supportStartMs, 1014);
    assert.equal(t.visibleUntilMs, 7900);
    assert.equal(t.eventEndMs, 8350);
    assert.equal(t.exitFadeMs, 450);
  });

  it("holds text through ~7.5s on an 8.38s scene", () => {
    const t = computeOnScreenTextTiming(8.38, 4);
    assert.ok(t.visibleUntilMs >= 7500);
    assert.ok(t.eventEndMs <= 8380);
  });

  it("falls back to static full-duration for very short scenes", () => {
    const t = computeOnScreenTextTiming(1.5, 4);
    assert.equal(t.animate, false);
    assert.equal(t.visibleUntilMs, 1500);
    assert.equal(t.eventEndMs, 1500);
    assert.equal(t.exitFadeMs, 0);
  });

  it("never ends before it starts and stays within scene", () => {
    for (const d of [0.5, 1, 2, 3.2, 6, 8.38, 12]) {
      const t = computeOnScreenTextTiming(d, 4);
      assert.ok(t.eventEndMs <= d * 1000 + 1, `scene ${d}s`);
      assert.ok(t.visibleUntilMs >= t.entranceEndMs, `scene ${d}s`);
      assert.ok(t.eventEndMs >= t.visibleUntilMs, `scene ${d}s`);
    }
  });

  it("resolveOstAnimationPreset maps env aliases", () => {
    assert.equal(resolveOstAnimationPreset("static"), "static");
    assert.equal(resolveOstAnimationPreset("stagger"), "stagger-fade-slide");
    assert.equal(
      resolveOstAnimationPreset("stagger-fade-slide"),
      "stagger-fade-slide"
    );
    assert.equal(resolveOstAnimationPreset(""), "stagger-fade-slide");
    assert.equal(resolveOstAnimationPreset(null), "stagger-fade-slide");
  });

  it("missing ostLayoutVersion fails provenance / preview current", () => {
    assert.equal(
      ostProvenanceMatches({
        ostLayoutVersion: undefined,
        ostAnimationPreset: "stagger-fade-slide",
      }),
      false
    );
    assert.equal(
      isComposedVideoVisuallyCurrent({
        status: "succeeded",
        ostLayoutVersion: undefined,
        ostAnimationPreset: "stagger-fade-slide",
      }),
      false
    );
  });

  it("version mismatch fails; matching stamp + succeeded is current", () => {
    assert.equal(
      ostProvenanceMatches({
        ostLayoutVersion: 7,
        ostAnimationPreset: "stagger-fade-slide",
      }),
      false
    );
    assert.equal(
      isComposedVideoVisuallyCurrent({
        status: "succeeded",
        ostLayoutVersion: OST_LAYOUT_VERSION,
        ostAnimationPreset: resolveOstAnimationPreset(),
      }),
      true
    );
  });

  it("content current requires burned-in text match (strict null)", () => {
    const layoutOk = {
      status: "succeeded" as const,
      ostLayoutVersion: OST_LAYOUT_VERSION,
      ostAnimationPreset: resolveOstAnimationPreset(),
    };
    assert.equal(
      isComposedVideoContentCurrent({
        composed: layoutOk,
        onScreenText: "TITLE",
        narration: "Line",
      }),
      false
    );
    assert.equal(
      isComposedVideoContentCurrent({
        composed: {
          ...layoutOk,
          onScreenTextUsed: "TITLE",
          voiceScriptUsed: "Line",
        },
        onScreenText: "TITLE",
        narration: "Line",
      }),
      true
    );
    assert.equal(
      isComposedVideoContentCurrent({
        composed: {
          ...layoutOk,
          onScreenTextUsed: "",
          voiceScriptUsed: "",
        },
        onScreenText: "",
        narration: "",
      }),
      true
    );
  });
});
