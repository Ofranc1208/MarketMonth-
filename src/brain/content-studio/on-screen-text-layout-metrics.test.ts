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
  resolveOstTitleColorHex,
  resolveOstTitleColorPreset,
} from "@/brain/content-studio/on-screen-text-spec";

describe("on-screen-text-spec", () => {
  it("exposes layout version 13 after two-headline OST", () => {
    assert.equal(OST_LAYOUT_VERSION, 13);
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

  it("holds 4s then fades on a 5s scene when Hide at is empty", () => {
    const t = computeOnScreenTextTiming(5, 1);
    assert.equal(t.animate, true);
    assert.equal(t.lineStartMs[0], 100);
    assert.equal(t.visibleUntilMs, 4100);
    assert.equal(t.eventEndMs, 4550);
    assert.equal(t.exitFadeMs, 450);
  });

  it("falls back to static full-duration for very short scenes", () => {
    const t = computeOnScreenTextTiming(1.5, 4);
    assert.equal(t.animate, false);
    assert.equal(t.visibleUntilMs, 1500);
    assert.equal(t.eventEndMs, 1500);
    assert.equal(t.exitFadeMs, 0);
  });

  it("applies appear 0.5 / hide 5 on a 7s scene", () => {
    const t = computeOnScreenTextTiming(7, 4, {
      appearAfterSeconds: 0.5,
      hideAtSeconds: 5,
    });
    assert.equal(t.animate, true);
    assert.deepEqual(t.lineStartMs, [500, 613, 726, 839]);
    assert.equal(t.entranceEndMs, 1189);
    assert.equal(t.visibleUntilMs, 5000);
    assert.equal(t.eventEndMs, 5450);
    assert.equal(t.exitFadeMs, 450);
  });

  it("clamps appear below hide and hide to duration", () => {
    const t = computeOnScreenTextTiming(7, 2, {
      appearAfterSeconds: 6,
      hideAtSeconds: 5,
    });
    assert.ok(t.lineStartMs[0]! < 5000);
    assert.equal(t.visibleUntilMs, 5000);
    const late = computeOnScreenTextTiming(7, 2, {
      appearAfterSeconds: 0.5,
      hideAtSeconds: 99,
    });
    assert.ok(late.visibleUntilMs <= 7000);
    assert.ok(late.eventEndMs <= 7000);
  });

  it("times two headlines independently then keeps both opaque", () => {
    const t = computeOnScreenTextTiming(8, 2, null, [
      {
        lineCount: 1,
        cues: { appearAfterSeconds: 0.1, hideAtSeconds: null },
      },
      {
        lineCount: 1,
        cues: { appearAfterSeconds: 2.2, hideAtSeconds: null },
      },
    ]);
    assert.equal(t.lineStartMs[0], 100);
    assert.equal(t.lineStartMs[1], 2200);
    assert.ok(t.lineVisibleUntilMs[0]! >= 2200);
    assert.ok(t.lineVisibleUntilMs[1]! >= 2200);
    assert.ok(t.lineVisibleUntilMs[0]! === t.lineVisibleUntilMs[1]);
    assert.ok(t.visibleUntilMs >= 4100);
  });

  it("defaults H2 appear to H1 + 2.2s when H2 cue is omitted", () => {
    const t = computeOnScreenTextTiming(8, 2, null, [
      { lineCount: 1, cues: { appearAfterSeconds: 0.1 } },
      { lineCount: 1, cues: {} },
    ]);
    assert.equal(t.lineStartMs[1], 2300);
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
    assert.equal(
      isComposedVideoContentCurrent({
        composed: {
          ...layoutOk,
          onScreenTextUsed: "TITLE",
          voiceScriptUsed: "Line",
          ostHideAtUsed: 5,
        },
        onScreenText: "TITLE",
        narration: "Line",
        ostHideAtSeconds: 3,
      }),
      false
    );
    assert.equal(
      isComposedVideoContentCurrent({
        composed: {
          ...layoutOk,
          onScreenTextUsed: "TITLE",
          voiceScriptUsed: "Line",
          ostAppearAfterUsed: 0.5,
          ostHideAtUsed: 5,
        },
        onScreenText: "TITLE",
        narration: "Line",
        ostAppearAfterSeconds: 0.5,
        ostHideAtSeconds: 5,
      }),
      true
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
        ostTitleColor: "yellow",
      }),
      false
    );
  });

  it("resolves Shorts title color presets", () => {
    assert.equal(resolveOstTitleColorPreset(null), "sage");
    assert.equal(resolveOstTitleColorPreset("red"), "red");
    assert.equal(resolveOstTitleColorHex("yellow"), "#FFE14D");
    assert.equal(resolveOstTitleColorHex("sage"), "#B8D65C");
    assert.equal(resolveOstTitleColorHex("red"), "#FF0033");
    assert.equal(resolveOstTitleColorHex("sage", "#aabbcc"), "#AABBCC");
    assert.equal(resolveOstTitleColorHex("yellow", "not-a-hex"), "#FFE14D");
  });
});
