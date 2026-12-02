import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildOperatorAcceptedMotion,
  carryLastSuccessfulAsset,
  lastSuccessfulMatchesScene,
  lastSuccessfulPreviewUrl,
  operatorAcceptedMatchesScene,
  resolveLastSuccessfulAsset,
  snapshotLastSuccessfulAsset,
} from "./scene-video-last-good";
import type { SceneVideoState } from "./scene-video-state";

const CLIP = "http://localhost:3500/api/media/test/good.mp4";
const STILL = "http://localhost:3500/api/media/test/still.png";
const REPLACED_STILL = "http://localhost:3500/api/media/test/still-2.png";

describe("resolveLastSuccessfulAsset", () => {
  it("hydrates flattened succeeded URL as last-good", () => {
    const last = resolveLastSuccessfulAsset({
      status: "succeeded",
      assetUrl: CLIP,
      sourceImageUrl: STILL,
      sourceRevision: "rev1",
      promptUsed: "Animate",
    });
    assert.equal(last?.assetUrl, CLIP);
    assert.equal(last?.sourceImageUrl, STILL);
  });

  it("prefers nested lastSuccessfulAsset over flattened failed fields", () => {
    const last = resolveLastSuccessfulAsset({
      status: "failed",
      lastSuccessfulAsset: {
        assetUrl: CLIP,
        sourceImageUrl: STILL,
        motionPromptUsed: "Sip",
      },
    });
    assert.equal(last?.assetUrl, CLIP);
  });

  it("does not treat failed flattened URL as last-good", () => {
    const last = resolveLastSuccessfulAsset({
      status: "failed",
      assetUrl: CLIP,
    });
    assert.equal(last, undefined);
  });
});

describe("lastSuccessfulMatchesScene", () => {
  it("matches still URL and motion prompt", () => {
    const last = {
      assetUrl: CLIP,
      sourceImageUrl: STILL,
      motionPromptUsed: "Sip slowly",
    };
    assert.equal(
      lastSuccessfulMatchesScene(last, {
        motionPrompt: "Sip slowly",
        render: { assetUrl: STILL },
      }),
      true
    );
  });

  it("is Previous when motion prompt changed", () => {
    const last = {
      assetUrl: CLIP,
      sourceImageUrl: STILL,
      motionPromptUsed: "Sip slowly",
    };
    assert.equal(
      lastSuccessfulMatchesScene(last, {
        motionPrompt: "Different motion",
        render: { assetUrl: STILL },
      }),
      false
    );
  });
});

describe("operator accepted motion", () => {
  const ACCEPTED_AT = "2026-08-19T16:00:00.000Z";
  const sceneAfterStillSwap = {
    motionPrompt: "Sip slowly",
    render: { assetUrl: REPLACED_STILL },
  };
  const staleLast = {
    assetUrl: CLIP,
    sourceImageUrl: STILL,
    motionPromptUsed: "Sip slowly",
  };

  it("keeps a clip current after the operator accepts the swapped still", () => {
    assert.equal(
      lastSuccessfulMatchesScene(staleLast, sceneAfterStillSwap),
      false
    );
    const accepted = buildOperatorAcceptedMotion(
      sceneAfterStillSwap,
      ACCEPTED_AT
    );
    assert.equal(
      lastSuccessfulMatchesScene(staleLast, {
        ...sceneAfterStillSwap,
        video: { operatorAcceptedAsset: accepted },
      }),
      true
    );
  });

  it("expires when the still is replaced again", () => {
    const accepted = buildOperatorAcceptedMotion(
      sceneAfterStillSwap,
      ACCEPTED_AT
    );
    assert.equal(
      operatorAcceptedMatchesScene(accepted, {
        motionPrompt: "Sip slowly",
        render: { assetUrl: "http://localhost:3500/api/media/test/still-3.png" },
      }),
      false
    );
  });

  it("expires when the motion prompt is edited", () => {
    const accepted = buildOperatorAcceptedMotion(
      sceneAfterStillSwap,
      ACCEPTED_AT
    );
    assert.equal(
      operatorAcceptedMatchesScene(accepted, {
        motionPrompt: "Push in fast",
        render: { assetUrl: REPLACED_STILL },
      }),
      false
    );
  });

  it("never marks a scene current when there is no clip", () => {
    const accepted = buildOperatorAcceptedMotion(
      sceneAfterStillSwap,
      ACCEPTED_AT
    );
    assert.equal(
      lastSuccessfulMatchesScene(undefined, {
        ...sceneAfterStillSwap,
        video: { operatorAcceptedAsset: accepted },
      }),
      false
    );
  });

  it("rides along a failed retry so the approval is not revoked", () => {
    const accepted = buildOperatorAcceptedMotion(
      sceneAfterStillSwap,
      ACCEPTED_AT
    );
    const carried = carryLastSuccessfulAsset({
      status: "stale",
      assetUrl: CLIP,
      sourceImageUrl: STILL,
      operatorAcceptedAsset: accepted,
    });
    assert.equal(carried.operatorAcceptedAsset?.stillUrl, REPLACED_STILL);
  });
});

describe("carryLastSuccessfulAsset", () => {
  it("survives a failed latest attempt", () => {
    const prior: SceneVideoState = {
      status: "succeeded",
      assetUrl: CLIP,
      sourceImageUrl: STILL,
    };
    const carried = carryLastSuccessfulAsset(prior);
    assert.equal(carried.lastSuccessfulAsset?.assetUrl, CLIP);
    const snap = snapshotLastSuccessfulAsset({
      video: {
        assetUrl: CLIP,
        sourceImageUrl: STILL,
        completedAt: "2026-08-19T15:00:00.000Z",
      },
      motionPromptUsed: "Sip",
    });
    assert.equal(snap?.motionPromptUsed, "Sip");
    assert.equal(lastSuccessfulPreviewUrl({ status: "failed", lastSuccessfulAsset: snap }), CLIP);
  });
});
