import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildGeminiVoicePrompt,
  generateGeminiVoice,
  isTransientTtsFailure,
} from "./gemini-voice-generate";
import { GEMINI_TTS_PCM_SAMPLE_RATE } from "./pcm-to-wav";

describe("generateGeminiVoice", () => {
  it("builds delimited prompt so delivery instructions wrap <script>", () => {
    const prompt = buildGeminiVoicePrompt("Why is magnesium attracting attention?");
    assert.match(prompt, /high energy|energetic|exciting|brisk pacing/i);
    assert.match(prompt, /Read only the text between <script> tags/i);
    assert.match(
      prompt,
      /<script>\nWhy is magnesium attracting attention\?\n<\/script>/
    );
  });

  it("prefers scene voiceDirection over default style", () => {
    const prompt = buildGeminiVoicePrompt(
      "Why is magnesium attracting attention?",
      "Deliver with confident, curious energy like a wellness presenter."
    );
    assert.match(prompt, /confident, curious energy/i);
    assert.doesNotMatch(prompt, /high energy|viral Shorts hook/i);
    assert.match(
      prompt,
      /<script>\nWhy is magnesium attracting attention\?\n<\/script>/
    );
  });

  it("wraps injected PCM as WAV with measured duration", async () => {
    const pcm = Buffer.alloc(GEMINI_TTS_PCM_SAMPLE_RATE * 2, 0); // 1s
    const audio = await generateGeminiVoice("Exact saved narration.", {
      config: {
        apiKey: "test-key",
        model: "test-tts-model",
        voiceName: "Puck",
      },
      generateContent: async ({ prompt }) => {
        assert.match(prompt, /<script>\nExact saved narration\.\n<\/script>/);
        assert.doesNotMatch(prompt, /visualPrompt|onScreenText/i);
        return {
          inlineData: {
            data: pcm.toString("base64"),
            mimeType: "audio/L16",
          },
        };
      },
    });

    assert.equal(audio.provider, "gemini");
    assert.equal(audio.model, "test-tts-model");
    assert.equal(audio.scriptUsed, "Exact saved narration.");
    assert.equal(audio.mimeType, "audio/wav");
    assert.equal(audio.durationSeconds, 1);
    assert.equal(audio.bytes.toString("ascii", 0, 4), "RIFF");
  });
});

describe("generateGeminiVoice transient retry", () => {
  const config = {
    apiKey: "test-key",
    model: "test-tts-model",
    voiceName: "Puck",
  };
  const onePcmSecond = Buffer.alloc(GEMINI_TTS_PCM_SAMPLE_RATE * 2, 0);
  const pcmResponse = {
    inlineData: {
      data: onePcmSecond.toString("base64"),
      mimeType: "audio/L16",
    },
  };
  // Real Gemini INTERNAL body, as surfaced through the SDK error message.
  const internalError = new Error(
    '{"error":{"code":500,"message":"An internal error has occurred.","status":"INTERNAL"}}'
  );

  it("retries a provider INTERNAL and succeeds on the next attempt", async () => {
    let calls = 0;
    const audio = await generateGeminiVoice("Exact saved narration.", {
      config,
      sleep: async () => {},
      generateContent: async () => {
        calls += 1;
        if (calls === 1) throw internalError;
        return pcmResponse;
      },
    });

    assert.equal(calls, 2);
    assert.equal(audio.durationSeconds, 1);
    assert.equal(audio.mimeType, "audio/wav");
  });

  it("does not retry a non-transient rejection", async () => {
    let calls = 0;
    await assert.rejects(
      generateGeminiVoice("Exact saved narration.", {
        config,
        sleep: async () => {},
        generateContent: async () => {
          calls += 1;
          throw new Error(
            '{"error":{"code":400,"message":"API key not valid","status":"INVALID_ARGUMENT"}}'
          );
        },
      }),
      /Gemini TTS failed: .*API key not valid/
    );
    assert.equal(calls, 1);
  });

  it("gives up after three attempts on a persistent INTERNAL", async () => {
    let calls = 0;
    await assert.rejects(
      generateGeminiVoice("Exact saved narration.", {
        config,
        sleep: async () => {},
        generateContent: async () => {
          calls += 1;
          throw internalError;
        },
      }),
      /Gemini TTS failed: .*INTERNAL/
    );
    assert.equal(calls, 3);
  });

  it("classifies transient versus terminal provider failures", () => {
    assert.equal(isTransientTtsFailure(internalError), true);
    assert.equal(isTransientTtsFailure({ status: 503 }), true);
    assert.equal(isTransientTtsFailure({ status: "UNAVAILABLE" }), true);
    assert.equal(isTransientTtsFailure(new Error("ETIMEDOUT")), true);
    assert.equal(
      isTransientTtsFailure(new Error("API key not valid")),
      false
    );
    assert.equal(
      isTransientTtsFailure(new Error("Gemini TTS returned no audio data")),
      false
    );
  });
});
