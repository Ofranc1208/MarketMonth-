import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createH3Engine } from "./comfy-h3/engine";
import { VIDEO_ENGINE_IDS } from "./contract";
import { resolveDefaultVideoEngineId } from "./registry";
import { createVeoEngine } from "./veo/engine";

describe("VideoEngine conformance", () => {
  it("allowlist is exactly veo and runpod-comfy", () => {
    assert.deepEqual([...VIDEO_ENGINE_IDS], ["veo", "runpod-comfy"]);
  });

  it("startup default is MiniMax H3 when MM_VIDEO_PROVIDER is unset", () => {
    const prev = process.env.MM_VIDEO_PROVIDER;
    delete process.env.MM_VIDEO_PROVIDER;
    try {
      assert.equal(resolveDefaultVideoEngineId(), "runpod-comfy");
    } finally {
      if (prev === undefined) delete process.env.MM_VIDEO_PROVIDER;
      else process.env.MM_VIDEO_PROVIDER = prev;
    }
  });

  it("Veo wrapper exposes the contract methods", () => {
    const engine = createVeoEngine();
    assert.equal(engine.id, "veo");
    assert.equal(typeof engine.healthCheck, "function");
    assert.equal(typeof engine.normalizeDuration, "function");
    assert.equal(typeof engine.submit, "function");
    assert.equal(typeof engine.getStatus, "function");
    assert.equal(typeof engine.getResult, "function");
    assert.equal(typeof engine.classifyError, "function");
    const plan = engine.normalizeDuration(7.3);
    assert.ok(plan.requestedSeconds > 0);
  });

  it("H3 engine exposes the contract methods and its own duration rule", () => {
    const engine = createH3Engine();
    assert.equal(engine.id, "runpod-comfy");
    const plan = engine.normalizeDuration(7.3);
    assert.equal(plan.requestedSeconds, 7);
    assert.ok(plan.frames && (plan.frames - 5) % 17 === 0);
  });
});
