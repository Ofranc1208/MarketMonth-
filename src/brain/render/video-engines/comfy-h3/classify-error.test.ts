import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  SHORT_VIDEO_POD_STOPPED,
  SHORT_VIDEO_TUNNEL_DOWN,
  SHORT_VIDEO_WORKFLOW_INCOMPATIBLE,
  classifyComfyProviderError,
} from "./classify-error";
import { ComfyClientError } from "./client";
import { ComfyWorkflowIncompatibleError } from "./workflow-manifest";

describe("classifyComfyProviderError", () => {
  it("maps tunnel refusal", () => {
    const classified = classifyComfyProviderError(
      new ComfyClientError(
        "short_video.tunnel_down",
        "SSH tunnel is not running. Open the tunnel, then retry."
      )
    );
    assert.equal(classified.code, SHORT_VIDEO_TUNNEL_DOWN);
    assert.equal(classified.status, 503);
    assert.equal(classified.retryable, true);
  });

  it("maps incompatible graph as non-retryable 422", () => {
    const classified = classifyComfyProviderError(
      new ComfyWorkflowIncompatibleError("fingerprint", "COMFY_WORKFLOW_INCOMPATIBLE: graph fingerprint drifted")
    );
    assert.equal(classified.code, SHORT_VIDEO_WORKFLOW_INCOMPATIBLE);
    assert.equal(classified.status, 422);
    assert.equal(classified.retryable, false);
  });

  it("maps a stopped pod from the message", () => {
    const classified = classifyComfyProviderError(
      new Error("Pod is stopped. Start it in RunPod, then retry.")
    );
    assert.equal(classified.code, SHORT_VIDEO_POD_STOPPED);
    assert.equal(classified.status, 503);
  });
});
