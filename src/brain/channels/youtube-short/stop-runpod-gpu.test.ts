import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { RunPodControlError } from "@/brain/render/video-engines/comfy-h3/pod-control";

import { stopRunpodGpuForAtom } from "./stop-runpod-gpu";

describe("stopRunpodGpuForAtom", () => {
  it("treats a deleted / stale RUNPOD_POD_ID as an already-stopped no-op", async () => {
    const result = await stopRunpodGpuForAtom("atom_no_bundle", {
      stopPod: async () => {
        throw new RunPodControlError(
          "short_video.runpod_stop_failed",
          '{"error":"stop pod: Attempted to stop pod that does not exist.","status":500}',
          true
        );
      },
    });
    assert.equal(result.ok, true);
    if (!result.ok) throw new Error("expected no-op success");
    assert.equal(result.status, 200);
    assert.match(result.message, /No RunPod GPU to stop/);
  });

  it("still surfaces genuine RunPod failures as 502", async () => {
    const result = await stopRunpodGpuForAtom("atom_no_bundle", {
      stopPod: async () => {
        throw new RunPodControlError(
          "short_video.runpod_stop_failed",
          "RunPod stop failed (503)",
          true
        );
      },
    });
    assert.equal(result.ok, false);
    if (result.ok) throw new Error("expected failure");
    assert.equal(result.status, 502);
    assert.equal(result.code, "short_video.runpod_stop_failed");
  });

  it("passes through a real stop", async () => {
    const result = await stopRunpodGpuForAtom("atom_no_bundle", {
      stopPod: async () => ({ ok: true as const, podId: "pod_123" }),
    });
    assert.equal(result.ok, true);
    if (!result.ok) throw new Error("expected success");
    assert.equal(result.podId, "pod_123");
  });
});
