import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { patchH3Workflow } from "./patch-workflow";
import {
  ComfyWorkflowIncompatibleError,
  buildWorkflowManifest,
  computeWorkflowFingerprint,
  isApiFormatWorkflow,
  type ComfyApiWorkflow,
} from "./workflow-manifest";

const workflow: ComfyApiWorkflow = {
  "12": {
    class_type: "LoadImage",
    inputs: { image: "old.png" },
  },
  "40": {
    class_type: "MiniMaxH3",
    inputs: {
      prompt: "old prompt",
      length: 81,
      ckpt_name: "h3-pruned.safetensors",
      sampler_name: "res_multistep",
      steps: 20,
    },
  },
  "88": {
    class_type: "SaveVideo",
    inputs: { filename_prefix: "ComfyUI" },
  },
};

const targets = {
  firstFrame: { nodeId: "12", classType: "LoadImage", inputKey: "image" },
  prompt: { nodeId: "40", classType: "MiniMaxH3", inputKey: "prompt" },
  duration: { nodeId: "40", classType: "MiniMaxH3", inputKey: "length" },
  filenamePrefix: {
    nodeId: "88",
    classType: "SaveVideo",
    inputKey: "filename_prefix",
  },
} as const;

describe("patchH3Workflow", () => {
  it("recognizes API format and rejects UI format", () => {
    assert.equal(isApiFormatWorkflow(workflow), true);
    assert.equal(
      isApiFormatWorkflow({ last_node_id: 1, nodes: [{ pos: [0, 0] }] }),
      false
    );
  });

  it("patches only the four targets", () => {
    const manifest = buildWorkflowManifest({ workflow, patchTargets: targets });
    const patched = patchH3Workflow({
      workflow,
      manifest,
      imageFileName: "scene5.png",
      prompt: "Camera pushes in slowly",
      duration: { requestedSeconds: 8, frames: 192 },
      filenamePrefix: "marketmonth/atom/scene5",
    });
    assert.equal(patched["12"]?.inputs?.image, "scene5.png");
    assert.equal(patched["40"]?.inputs?.prompt, "Camera pushes in slowly");
    assert.equal(patched["40"]?.inputs?.length, 192);
    assert.equal(
      patched["88"]?.inputs?.filename_prefix,
      "marketmonth/atom/scene5"
    );
    assert.equal(patched["40"]?.inputs?.ckpt_name, "h3-pruned.safetensors");
    assert.equal(patched["40"]?.inputs?.sampler_name, "res_multistep");
    assert.equal(patched["40"]?.inputs?.steps, 20);
  });

  it("fails closed on fingerprint drift", () => {
    const manifest = buildWorkflowManifest({ workflow, patchTargets: targets });
    const drifted: ComfyApiWorkflow = {
      ...workflow,
      "40": {
        ...workflow["40"]!,
        inputs: { ...workflow["40"]!.inputs, steps: 99 },
      },
    };
    assert.notEqual(
      computeWorkflowFingerprint(drifted),
      manifest.fingerprint
    );
    assert.throws(
      () =>
        patchH3Workflow({
          workflow: drifted,
          manifest,
          imageFileName: "x.png",
          prompt: "p",
          duration: { requestedSeconds: 8, frames: 192 },
          filenamePrefix: "x",
        }),
      ComfyWorkflowIncompatibleError
    );
  });
});
