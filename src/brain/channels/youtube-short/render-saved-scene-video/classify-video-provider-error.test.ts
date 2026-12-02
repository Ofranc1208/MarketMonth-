import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  VeoEmptyResultError,
  veoEmptyGenerationError,
  inspectVeoGenerateResponse,
} from "@/brain/render/adapters/veo-generate-response";
import { VeoDailyBudgetExceededError } from "@/brain/render/veo-submission-budget";

import {
  classifyVideoProviderFailure,
  isVeoQuotaExhausted,
  SHORT_VIDEO_AUDIO_PROCESSING_FAILED,
  SHORT_VIDEO_CONTENT_BLOCKED,
  SHORT_VIDEO_EMPTY_GENERATION,
  SHORT_VIDEO_PROVIDER_FAILED,
  SHORT_VIDEO_PROVIDER_QUOTA_EXCEEDED,
  SHORT_VIDEO_PROVIDER_RATE_LIMITED,
  SHORT_VIDEO_PROVIDER_TIMEOUT,
  VEO_AUDIO_PROCESSING_OPERATOR_MESSAGE,
  VEO_QUOTA_OPERATOR_MESSAGE,
} from "./classify-video-provider-error";

const GOOGLE_AUDIO_RAI =
  "We encountered an issue with the audio for your prompt, which means we could not create your video. This can sometimes happen due to our safety filters or other processing issues. Please modify your request and try again. You have not been charged for this request.";

const CELEBRITY_RAI =
  "Sorry, we can’t create videos from input images containing celebrity or their likenesses.";

const GOOGLE_QUOTA_JSON =
  '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits. To monitor your current usage, head to: https://ai.dev/rate-limit. ","status":"RESOURCE_EXHAUSTED"}}';

describe("classifyVideoProviderFailure", () => {
  it("maps Google quota JSON to 429 quota_exceeded, not retryable", () => {
    const classified = classifyVideoProviderFailure(new Error(GOOGLE_QUOTA_JSON));
    assert.equal(classified.status, 429);
    assert.equal(classified.code, SHORT_VIDEO_PROVIDER_QUOTA_EXCEEDED);
    assert.equal(classified.message, VEO_QUOTA_OPERATOR_MESSAGE);
    assert.equal(classified.retryable, false);
    assert.doesNotMatch(classified.message, /RESOURCE_EXHAUSTED/);
  });

  it("maps RetryInfo / per-minute to rate_limited and retryable", () => {
    const classified = classifyVideoProviderFailure(
      new Error("RESOURCE_EXHAUSTED RATE_LIMIT_EXCEEDED retryDelay 20s PerMinute")
    );
    assert.equal(classified.status, 429);
    assert.equal(classified.code, SHORT_VIDEO_PROVIDER_RATE_LIMITED);
    assert.equal(classified.retryable, true);
  });

  it("maps empty generation as 422 with one manual retry", () => {
    const first = classifyVideoProviderFailure(
      new Error("Veo returned no generated video"),
      { sourceRevision: "rev-a" }
    );
    assert.equal(first.status, 422);
    assert.equal(first.code, SHORT_VIDEO_EMPTY_GENERATION);
    assert.equal(first.retryable, true);
    const second = classifyVideoProviderFailure(
      new Error("Veo returned no generated video"),
      {
        sourceRevision: "rev-a",
        priorEmptyAttempts: first.emptyGenerationAttempts,
        priorEmptyRevision: "rev-a",
      }
    );
    assert.equal(second.retryable, false);
    const afterChange = classifyVideoProviderFailure(
      new Error("Veo returned no generated video"),
      {
        sourceRevision: "rev-b",
        priorEmptyAttempts: 2,
        priorEmptyRevision: "rev-a",
      }
    );
    assert.equal(afterChange.retryable, true);
  });

  it("maps explicit safety block as content_blocked, not empty", () => {
    const classified = classifyVideoProviderFailure(
      new Error("Request blocked by IMAGE_SAFETY filter")
    );
    assert.equal(classified.status, 422);
    assert.equal(classified.code, SHORT_VIDEO_CONTENT_BLOCKED);
    assert.equal(classified.retryable, false);
  });

  it("maps leftover Veo RAI filter text as content_blocked", () => {
    const classified = classifyVideoProviderFailure(
      new Error(
        "Veo RAI filter blocked this generation: Sorry, we can’t create videos from input images containing celebrity or their likenesses."
      )
    );
    assert.equal(classified.status, 422);
    assert.equal(classified.code, SHORT_VIDEO_CONTENT_BLOCKED);
    assert.equal(classified.retryable, false);
  });

  it("maps structured audio_processing_failed kind without matching error.message phrases", () => {
    const err = new VeoEmptyResultError({
      kind: "audio_processing_failed",
      providerReason: GOOGLE_AUDIO_RAI,
      raiMediaFilteredCount: 1,
      raiMediaFilteredReasons: [GOOGLE_AUDIO_RAI],
    });
    assert.doesNotMatch(err.message, /audio for your prompt/);
    const first = classifyVideoProviderFailure(err, { sourceRevision: "rev-a" });
    assert.equal(first.status, 422);
    assert.equal(first.code, SHORT_VIDEO_AUDIO_PROCESSING_FAILED);
    assert.match(first.message, /audio-processing/i);
    assert.doesNotMatch(first.message, /blocked this still or prompt/i);
    assert.match(first.providerReason, /audio for your prompt/);
    assert.ok(first.message.startsWith(VEO_AUDIO_PROCESSING_OPERATOR_MESSAGE));
    assert.equal(first.retryable, true);
    assert.equal(first.audioProcessingAttempts, 1);
    assert.equal(first.emptyGenerationAttempts, undefined);
    const second = classifyVideoProviderFailure(err, {
      sourceRevision: "rev-a",
      priorAudioAttempts: first.audioProcessingAttempts,
      priorAudioRevision: "rev-a",
    });
    assert.equal(second.code, SHORT_VIDEO_AUDIO_PROCESSING_FAILED);
    assert.equal(second.retryable, false);
    assert.equal(second.audioProcessingAttempts, 2);
    assert.equal(second.emptyGenerationAttempts, undefined);
  });

  it("maps Google audio RAI fixture through inspect to audio_processing_failed", () => {
    const err = veoEmptyGenerationError(
      inspectVeoGenerateResponse({
        generatedVideos: [],
        raiMediaFilteredCount: 1,
        raiMediaFilteredReasons: [GOOGLE_AUDIO_RAI],
      })
    );
    const classified = classifyVideoProviderFailure(err, {
      sourceRevision: "rev-a",
    });
    assert.equal(classified.code, SHORT_VIDEO_AUDIO_PROCESSING_FAILED);
    assert.equal(classified.retryable, true);
    assert.match(classified.providerReason, /audio for your prompt/);
    assert.equal(classified.emptyGenerationAttempts, undefined);
  });

  it("maps structured celebrity RAI to content_blocked, not audio", () => {
    const err = veoEmptyGenerationError(
      inspectVeoGenerateResponse({
        generatedVideos: [],
        raiMediaFilteredCount: 1,
        raiMediaFilteredReasons: [CELEBRITY_RAI],
      })
    );
    const classified = classifyVideoProviderFailure(err);
    assert.equal(classified.status, 422);
    assert.equal(classified.code, SHORT_VIDEO_CONTENT_BLOCKED);
    assert.equal(classified.retryable, false);
    assert.equal(classified.audioProcessingAttempts, undefined);
    assert.match(classified.providerReason, /celebrity/i);
  });

  it("maps structured empty_generation without RAI to empty_generation", () => {
    const err = veoEmptyGenerationError(
      inspectVeoGenerateResponse({ generatedVideos: [] })
    );
    const first = classifyVideoProviderFailure(err, { sourceRevision: "rev-a" });
    assert.equal(first.code, SHORT_VIDEO_EMPTY_GENERATION);
    assert.equal(first.retryable, true);
    assert.equal(first.emptyGenerationAttempts, 1);
    assert.equal(first.audioProcessingAttempts, undefined);
  });

  it("does not reuse emptyGenerationAttempts for audio retries", () => {
    const err = new VeoEmptyResultError({
      kind: "audio_processing_failed",
      providerReason: GOOGLE_AUDIO_RAI,
      raiMediaFilteredCount: 1,
      raiMediaFilteredReasons: [GOOGLE_AUDIO_RAI],
    });
    const classified = classifyVideoProviderFailure(err, {
      sourceRevision: "rev-a",
      priorEmptyAttempts: 1,
      priorEmptyRevision: "rev-a",
    });
    assert.equal(classified.code, SHORT_VIDEO_AUDIO_PROCESSING_FAILED);
    assert.equal(classified.retryable, true);
    assert.equal(classified.audioProcessingAttempts, 1);
    assert.equal(classified.emptyGenerationAttempts, undefined);
  });

  it("maps poll timeout to 504", () => {
    const classified = classifyVideoProviderFailure(
      new Error("Veo video generation timed out after 60 polls")
    );
    assert.equal(classified.status, 504);
    assert.equal(classified.code, SHORT_VIDEO_PROVIDER_TIMEOUT);
    assert.equal(classified.retryable, true);
  });

  it("maps a missing veo_submissions_daily table to store unavailable, not 502", () => {
    const err = new Error(
      'relation "veo_submissions_daily" does not exist'
    ) as Error & { code?: string };
    err.code = "42P01";
    const classified = classifyVideoProviderFailure(err);
    assert.equal(classified.status, 429);
    assert.equal(classified.code, SHORT_VIDEO_PROVIDER_QUOTA_EXCEEDED);
    assert.equal(
      classified.message,
      "Veo daily submission budget store is unavailable"
    );
    assert.equal(classified.retryable, false);
  });

  it("maps daily budget exceeded to quota, not retryable", () => {
    const classified = classifyVideoProviderFailure(
      new VeoDailyBudgetExceededError({
        budgetLimit: 10,
        budgetUsed: 10,
        budgetDay: "2026-08-19",
      })
    );
    assert.equal(classified.status, 429);
    assert.equal(classified.code, SHORT_VIDEO_PROVIDER_QUOTA_EXCEEDED);
    assert.equal(classified.retryable, false);
  });

  it("does not treat a missing GEMINI_API_KEY as quota", () => {
    assert.equal(
      isVeoQuotaExhausted("GEMINI_API_KEY is required when MM_VIDEO_PROVIDER=veo"),
      false
    );
    const classified = classifyVideoProviderFailure(
      new Error("GEMINI_API_KEY is required when MM_VIDEO_PROVIDER=veo")
    );
    assert.equal(classified.status, 502);
    assert.equal(classified.code, SHORT_VIDEO_PROVIDER_FAILED);
  });
});
