import { GoogleGenAI } from "@google/genai";

import {
  isRawPcmMime,
  pcmDurationSeconds,
  pcmToWav,
} from "./pcm-to-wav";

export type GeneratedVoiceAudio = {
  bytes: Buffer;
  mimeType: string;
  durationSeconds: number;
  model: string;
  provider: "gemini";
  scriptUsed: string;
};

export type GeminiVoiceConfig = {
  apiKey: string;
  model: string;
  voiceName: string;
};

type GeminiTtsResponse = { inlineData?: { data?: string; mimeType?: string } };

export type GeminiVoiceGenerateDeps = {
  config?: GeminiVoiceConfig;
  /** Scene voiceDirection — performance notes; never spoken. */
  voiceDirection?: string;
  /** Test injection — bypasses GoogleGenAI. */
  generateContent?: (input: {
    model: string;
    prompt: string;
    voiceName: string;
  }) => Promise<GeminiTtsResponse>;
  /** Test injection — bypasses retry backoff waits. */
  sleep?: (ms: number) => Promise<void>;
};

const DEFAULT_GEMINI_VOICE_STYLE = [
  "Speak with high energy: energetic, exciting, upbeat, and punchy — like a viral Shorts hook.",
  "Use brisk pacing (noticeably faster than a calm read). Sound lively and engaging, not sleepy or soft.",
].join("\n");

/** Build Gemini TTS prompt: style direction + delimited script (tags not spoken). */
export function buildGeminiVoicePrompt(
  narration: string,
  voiceDirection?: string
): string {
  const style = voiceDirection?.trim() || DEFAULT_GEMINI_VOICE_STYLE;
  return [
    style,
    "Read only the text between <script> tags. Do not speak the tags or these instructions.",
    "",
    "<script>",
    narration,
    "</script>",
  ].join("\n");
}

/**
 * Gemini TTS runs on a preview endpoint that intermittently answers INTERNAL /
 * UNAVAILABLE. Re-asking for the same narration is safe and cheap, so a bounded
 * retry keeps one provider hiccup from failing a whole scene render.
 */
const TTS_MAX_ATTEMPTS = 3;
const TTS_RETRY_BASE_MS = 500;

const RETRYABLE_HTTP_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const RETRYABLE_STATUS_WORDS =
  /\b(internal|unavailable|resource_exhausted|deadline_exceeded|aborted)\b/;
const RETRYABLE_NETWORK =
  /(etimedout|econnreset|epipe|socket hang up|fetch failed|timed out)/;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * True only for provider-side failures worth re-asking. Auth errors, prompt
 * rejections and malformed audio stay terminal so operators see them at once.
 */
export function isTransientTtsFailure(err: unknown): boolean {
  const source = err as { status?: unknown; code?: unknown } | null | undefined;
  for (const field of [source?.status, source?.code]) {
    if (typeof field === "number" && RETRYABLE_HTTP_STATUS.has(field)) {
      return true;
    }
    if (
      typeof field === "string" &&
      RETRYABLE_STATUS_WORDS.test(field.toLowerCase())
    ) {
      return true;
    }
  }
  const message = (
    err instanceof Error ? err.message : String(err ?? "")
  ).toLowerCase();
  if (/"code"\s*:\s*(408|429|500|502|503|504)\b/.test(message)) return true;
  return RETRYABLE_STATUS_WORDS.test(message) || RETRYABLE_NETWORK.test(message);
}

async function callWithTransientRetry(
  call: () => Promise<GeminiTtsResponse>,
  wait: (ms: number) => Promise<void>
): Promise<GeminiTtsResponse> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= TTS_MAX_ATTEMPTS; attempt += 1) {
    try {
      return await call();
    } catch (err) {
      lastError = err;
      if (attempt === TTS_MAX_ATTEMPTS || !isTransientTtsFailure(err)) break;
      // Jitter keeps concurrent scene renders from retrying in lockstep.
      await wait(TTS_RETRY_BASE_MS * attempt + Math.floor(Math.random() * 250));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function defaultGenerateContent(input: {
  model: string;
  prompt: string;
  voiceName: string;
  apiKey: string;
}): Promise<GeminiTtsResponse> {
  const ai = new GoogleGenAI({ apiKey: input.apiKey });
  const response = await ai.models.generateContent({
    model: input.model,
    contents: input.prompt,
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: input.voiceName,
          },
        },
      },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    if (part.inlineData?.data) {
      return {
        inlineData: {
          data: part.inlineData.data,
          mimeType: part.inlineData.mimeType,
        },
      };
    }
  }
  return {};
}

/**
 * Generate one scene voiceover via Gemini TTS. Returns WAV bytes + measured duration.
 * Does not upload or persist.
 */
export async function generateGeminiVoice(
  narration: string,
  deps: GeminiVoiceGenerateDeps = {}
): Promise<GeneratedVoiceAudio> {
  const script = narration.trim();
  if (!script) {
    throw new Error("Gemini voice requires non-empty narration");
  }

  const config = deps.config;
  if (!config?.apiKey?.trim()) {
    throw new Error("GEMINI_API_KEY is required when MM_VOICE_PROVIDER=gemini");
  }
  if (!config.model.trim()) {
    throw new Error("MM_VOICE_MODEL is required when MM_VOICE_PROVIDER=gemini");
  }
  const voiceName = config.voiceName.trim() || "Puck";
  const prompt = buildGeminiVoicePrompt(script, deps.voiceDirection);

  const injectedGenerateContent = deps.generateContent;
  const callProvider = injectedGenerateContent
    ? () =>
        injectedGenerateContent({
          model: config.model,
          prompt,
          voiceName,
        })
    : () =>
        defaultGenerateContent({
          model: config.model,
          prompt,
          voiceName,
          apiKey: config.apiKey,
        });

  let raw: GeminiTtsResponse;
  try {
    raw = await callWithTransientRetry(callProvider, deps.sleep ?? sleep);
  } catch (err) {
    const message =
      err instanceof Error ? err.message.slice(0, 400) : "Gemini TTS failed";
    throw new Error(`Gemini TTS failed: ${message}`);
  }

  const b64 = raw.inlineData?.data?.trim();
  if (!b64) {
    throw new Error("Gemini TTS returned no audio data");
  }

  let decoded: Buffer;
  try {
    decoded = Buffer.from(b64, "base64");
  } catch {
    throw new Error("Gemini TTS returned invalid audio encoding");
  }
  if (!decoded.length) {
    throw new Error("Gemini TTS returned empty audio bytes");
  }

  const responseMime = raw.inlineData?.mimeType?.trim();
  if (isRawPcmMime(responseMime)) {
    const durationSeconds = pcmDurationSeconds(decoded.length);
    if (!(durationSeconds > 0)) {
      throw new Error("Gemini TTS PCM produced non-positive duration");
    }
    return {
      bytes: pcmToWav(decoded),
      mimeType: "audio/wav",
      durationSeconds,
      model: config.model,
      provider: "gemini",
      scriptUsed: script,
    };
  }

  // Unexpected container — pass through with unknown duration (caller may omit).
  return {
    bytes: decoded,
    mimeType: responseMime || "application/octet-stream",
    durationSeconds: 0,
    model: config.model,
    provider: "gemini",
    scriptUsed: script,
  };
}
