import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  inspectVeoGenerateResponse,
  redactedVeoEmptyLog,
  redactedVeoRequestLog,
  resolveVeoEmptyKind,
  VeoEmptyResultError,
  veoEmptyGenerationError,
} from "./veo-generate-response";

const GOOGLE_AUDIO_RAI =
  "We encountered an issue with the audio for your prompt, which means we could not create your video. This can sometimes happen due to our safety filters or other processing issues. Please modify your request and try again. You have not been charged for this request.";

const CELEBRITY_RAI =
  "Sorry, we can’t create videos from input images containing celebrity or their likenesses.";

describe("inspectVeoGenerateResponse", () => {
  it("reads a successful generated video", () => {
    const inspection = inspectVeoGenerateResponse({
      generatedVideos: [{ video: { uri: "https://example.com/clip.mp4" } }],
      raiMediaFilteredCount: 0,
    });
    assert.equal(inspection.hasVideo, true);
    assert.equal(inspection.hasRaiSignal, false);
    assert.equal(inspection.video?.uri, "https://example.com/clip.mp4");
  });

  it("keeps RAI reasons up to 400 characters", () => {
    const long = `${"x".repeat(350)} please modify your request and try again.`;
    const inspection = inspectVeoGenerateResponse({
      generatedVideos: [],
      raiMediaFilteredCount: 1,
      raiMediaFilteredReasons: [long],
    });
    assert.ok(inspection.raiMediaFilteredReasons[0]!.length > 200);
    assert.ok(inspection.raiMediaFilteredReasons[0]!.length <= 400);
    assert.match(inspection.raiMediaFilteredReasons[0]!, /try again/);
  });

  it("resolves audio RAI to audio_processing_failed, not content_blocked", () => {
    const inspection = inspectVeoGenerateResponse({
      generatedVideos: [],
      raiMediaFilteredCount: 1,
      raiMediaFilteredReasons: [GOOGLE_AUDIO_RAI],
    });
    assert.equal(inspection.hasVideo, false);
    assert.equal(inspection.hasRaiSignal, true);
    assert.equal(resolveVeoEmptyKind(inspection), "audio_processing_failed");
    const err = veoEmptyGenerationError(inspection);
    assert.ok(err instanceof VeoEmptyResultError);
    assert.equal(err.kind, "audio_processing_failed");
    assert.match(err.providerReason, /audio for your prompt/);
    assert.equal(err.message, "Veo empty result: audio_processing_failed");
    assert.doesNotMatch(err.message, /audio for your prompt/);
  });

  it("resolves celebrity RAI to content_blocked", () => {
    const inspection = inspectVeoGenerateResponse({
      generatedVideos: [],
      raiMediaFilteredCount: 1,
      raiMediaFilteredReasons: [CELEBRITY_RAI],
    });
    assert.equal(inspection.hasRaiSignal, true);
    assert.equal(resolveVeoEmptyKind(inspection), "content_blocked");
    const err = veoEmptyGenerationError(inspection);
    assert.ok(err instanceof VeoEmptyResultError);
    assert.equal(err.kind, "content_blocked");
    assert.match(err.providerReason, /celebrity/i);
    assert.equal(err.message, "Veo empty result: content_blocked");
  });

  it("reads nested generateVideoResponse RAI fields", () => {
    const inspection = inspectVeoGenerateResponse({
      generateVideoResponse: {
        generatedVideos: [],
        raiMediaFilteredCount: 1,
        raiMediaFilteredReasons: ["Video safety violation"],
      },
    });
    assert.equal(inspection.hasRaiSignal, true);
    assert.equal(resolveVeoEmptyKind(inspection), "content_blocked");
    assert.deepEqual(redactedVeoEmptyLog(inspection).raiMediaFilteredReasons, [
      "Video safety violation",
    ]);
  });

  it("keeps empty_generation when there is no video and no RAI fields", () => {
    const inspection = inspectVeoGenerateResponse({
      generatedVideos: [],
    });
    assert.equal(inspection.hasVideo, false);
    assert.equal(inspection.hasRaiSignal, false);
    assert.equal(resolveVeoEmptyKind(inspection), "empty_generation");
    const err = veoEmptyGenerationError(inspection);
    assert.ok(err instanceof VeoEmptyResultError);
    assert.equal(err.kind, "empty_generation");
    assert.equal(err.message, "Veo empty result: empty_generation");
  });

  it("does not invent RAI from an empty reasons array and zero count", () => {
    const inspection = inspectVeoGenerateResponse({
      generatedVideos: [],
      raiMediaFilteredCount: 0,
      raiMediaFilteredReasons: [],
    });
    assert.equal(inspection.hasRaiSignal, false);
    assert.equal(resolveVeoEmptyKind(inspection), "empty_generation");
  });
});

describe("redactedVeoRequestLog", () => {
  it("logs model/duration/aspect/resolution, omitted generateAudio, still hash — never bytes", () => {
    const still = Buffer.from("kitchen-still-bytes");
    const log = redactedVeoRequestLog({
      model: "gemini-omni-1.1-flash",
      durationSeconds: 4,
      aspectRatio: "9:16",
      resolution: "720p",
      generateAudio: undefined,
      imageMimeType: "image/jpeg",
      imageBytes: still,
      prompt: "The woman looks at the supplement bottle in her hand.",
      elapsedMs: 42000,
    });
    assert.equal(log.model, "gemini-omni-1.1-flash");
    assert.equal(log.durationSeconds, 4);
    assert.equal(log.aspectRatio, "9:16");
    assert.equal(log.resolution, "720p");
    assert.equal(log.generateAudio, "omitted");
    assert.equal(log.stillMime, "image/jpeg");
    assert.equal(log.stillByteLength, still.length);
    assert.match(log.stillSha256, /^[a-f0-9]{64}$/);
    assert.match(log.promptHash, /^[a-f0-9]{64}$/);
    assert.equal(log.elapsedMs, 42000);
    const serialized = JSON.stringify(log);
    assert.doesNotMatch(serialized, /kitchen-still-bytes/);
    assert.doesNotMatch(serialized, /apiKey|GEMINI/);
  });
});
