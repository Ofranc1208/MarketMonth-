import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { GoogleGenAI } from "@google/genai";

import { resolveFfmpegPath } from "./resolve-ffmpeg-path";
import { veoStartQueueKey, withVeoStartSlot } from "./veo-start-queue";
import { redactedVeoRequestLog } from "./veo-generate-response";
import {
  releaseVeoDailyReservation,
  reserveVeoDailySubmission,
  VeoDailyBudgetExceededError,
} from "../veo-submission-budget";

export type GeneratedVeoVideo = {
  bytes: Buffer;
  /** Provider file before duration trim. Not the preview asset. */
  sourceBytes?: Buffer;
  mimeType: string;
  durationSeconds?: number;
  model: string;
  provider: "veo";
  promptUsed: string;
  resolution: string;
  aspectRatio: string;
};

export type VeoVideoConfig = {
  apiKey: string;
  model: string;
  resolution: string;
  aspectRatio: string;
  durationSeconds: number;
  /**
   * Developer API rejects this key on the retired generateVideos config.
   * Omni Interactions has no equivalent flag. Never put it on the wire.
   * Omitting it does not stop the model from returning speech. Spoken
   * performance is requested in the prompt, and the stored clip keeps
   * that soundtrack.
   */
  generateAudio?: boolean;
  pollIntervalMs: number;
  maxPollAttempts: number;
};

export type VeoVideoGenerateInput = {
  prompt: string;
  imageBytes: Buffer;
  imageMimeType: string;
};

export type OmniImageToVideoRequest = {
  model: string;
  input: Array<
    | { type: "image"; data: string; mime_type: string }
    | { type: "text"; text: string }
  >;
  generation_config: {
    video_config: { task: "image_to_video" };
  };
  response_format: {
    type: "video";
    aspect_ratio: "9:16" | "16:9";
    resolution: string;
  };
};

export type OmniVideoBlock = {
  data?: string;
  uri?: string;
  mime_type?: string;
};

export type OmniInteractionSnapshot = {
  id?: string;
  status?: string;
  output_video?: OmniVideoBlock;
  steps?: unknown;
  error?: { message?: string } | string;
};

export type OmniInteractionsClient = {
  create(params: OmniImageToVideoRequest): Promise<OmniInteractionSnapshot>;
  get(id: string): Promise<OmniInteractionSnapshot>;
};

export type VeoMp4Trim = (
  bytes: Buffer,
  maxSeconds: number
) => Promise<{ bytes: Buffer; durationSeconds: number }>;

export type VeoVideoGenerateDeps = {
  config?: VeoVideoConfig;
  /** Test injection — bypasses GoogleGenAI network. */
  generate?: (input: {
    model: string;
    prompt: string;
    imageBytes: Buffer;
    imageMimeType: string;
    config: VeoVideoConfig;
  }) => Promise<GeneratedVeoVideo>;
  /** Test injection — Interactions create/get. Polls use get, not create. */
  interactions?: OmniInteractionsClient;
  /** Test injection — skip ffmpeg. Production trims when the clip is longer. */
  trimMp4?: VeoMp4Trim;
};

const DEFAULT_POLL_MS = 10_000;
const DEFAULT_MAX_POLLS = 60;
const PENDING_STATUSES = new Set(["queued", "in_progress"]);
const FAILED_STATUSES = new Set([
  "failed",
  "cancelled",
  "incomplete",
  "budget_exceeded",
  "requires_action",
]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function omniAspectRatio(value: string): "9:16" | "16:9" {
  return value.trim() === "16:9" ? "16:9" : "9:16";
}

/**
 * Documented Interactions image-to-video body.
 * https://ai.google.dev/gemini-api/docs/omni
 * Duration is not a documented request field (output is about 3–10s). Exact
 * 4/6/8 second clips are produced by trimming after download.
 */
export function buildOmniImageToVideoRequest(input: {
  model: string;
  prompt: string;
  imageBytes: Buffer;
  imageMimeType: string;
  config: VeoVideoConfig;
}): OmniImageToVideoRequest {
  return {
    model: input.model,
    input: [
      {
        type: "image",
        data: input.imageBytes.toString("base64"),
        mime_type: input.imageMimeType,
      },
      { type: "text", text: input.prompt },
    ],
    generation_config: {
      video_config: { task: "image_to_video" },
    },
    response_format: {
      type: "video",
      aspect_ratio: omniAspectRatio(input.config.aspectRatio),
      resolution: input.config.resolution.trim() || "720p",
    },
  };
}

function videoBlock(value: unknown): OmniVideoBlock | undefined {
  if (!value || typeof value !== "object") return undefined;
  const rec = value as {
    type?: string;
    data?: unknown;
    uri?: unknown;
    mime_type?: unknown;
  };
  if (rec.type != null && rec.type !== "video") return undefined;
  const data = typeof rec.data === "string" ? rec.data : undefined;
  const uri = typeof rec.uri === "string" ? rec.uri : undefined;
  if (!data && !uri) return undefined;
  return {
    data,
    uri,
    mime_type: typeof rec.mime_type === "string" ? rec.mime_type : undefined,
  };
}

/** Inline SDK field first, then REST steps[].content video blocks. */
export function readOmniVideoPayload(
  snapshot: OmniInteractionSnapshot
): OmniVideoBlock | undefined {
  const direct = videoBlock(snapshot.output_video);
  if (direct) return direct;
  if (!Array.isArray(snapshot.steps)) return undefined;
  for (const step of snapshot.steps) {
    if (!step || typeof step !== "object") continue;
    const content = (step as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      const found = videoBlock(block);
      if (found) return found;
    }
  }
  return undefined;
}

export function omniInteractionErrorMessage(
  snapshot: OmniInteractionSnapshot
): string {
  const err = snapshot.error;
  if (typeof err === "string" && err.trim()) return err.trim().slice(0, 300);
  if (err && typeof err === "object" && typeof err.message === "string") {
    const message = err.message.trim();
    if (message) return message.slice(0, 300);
  }
  const status = snapshot.status?.trim() || "failed";
  return `Video generation ${status}`;
}

function isTerminalFailure(status: string | undefined): boolean {
  return Boolean(status && FAILED_STATUSES.has(status));
}

async function downloadVideoUri(input: {
  uri: string;
  apiKey: string;
  mimeType?: string;
}): Promise<{ bytes: Buffer; mimeType: string }> {
  const url = new URL(input.uri);
  if (!url.searchParams.has("key")) {
    url.searchParams.set("key", input.apiKey);
  }
  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Video download failed (${res.status})`);
  }
  const ab = await res.arrayBuffer();
  const mime =
    res.headers.get("content-type")?.split(";")[0]?.trim() ||
    input.mimeType ||
    "video/mp4";
  return { bytes: Buffer.from(ab), mimeType: mime };
}

function readLastFfmpegTimeSeconds(stderr: string): number | undefined {
  const matches = [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  const last = matches.at(-1);
  if (!last) return undefined;
  const seconds =
    Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
  return Number.isFinite(seconds) ? seconds : undefined;
}

function runFfmpeg(ffmpegPath: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, {
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve(stderr);
        return;
      }
      reject(
        new Error(
          `Could not trim the generated video (ffmpeg ${code ?? "unknown"}): ${stderr.slice(-400)}`
        )
      );
    });
  });
}

/** Duration-limited store that keeps the native soundtrack. */
export function omniStoredVideoFfmpegTail(maxSeconds: number): string[] {
  const tail = [
    "-map",
    "0:v:0",
    "-map",
    "0:a?",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
  ];
  if (!(maxSeconds > 0)) return tail;
  return ["-t", String(maxSeconds), ...tail];
}

async function trimMp4ToMaxSeconds(
  bytes: Buffer,
  maxSeconds: number
): Promise<{ bytes: Buffer; durationSeconds: number }> {
  const located = resolveFfmpegPath();
  if (!located.ok) {
    throw new Error(
      "Generated video is ready but ffmpeg is missing, so it could not be trimmed to the requested length"
    );
  }
  const dir = await mkdtemp(path.join(tmpdir(), "mm-omni-"));
  const inputPath = path.join(dir, "in.mp4");
  const outputPath = path.join(dir, "out.mp4");
  try {
    await writeFile(inputPath, bytes);
    const stderr = await runFfmpeg(located.path, [
      "-y",
      "-i",
      inputPath,
      ...omniStoredVideoFfmpegTail(maxSeconds),
      outputPath,
    ]);
    const trimmed = await readFile(outputPath);
    const parsed = readLastFfmpegTimeSeconds(stderr);
    const durationSeconds =
      parsed != null &&
      parsed > 0 &&
      Math.abs(parsed - maxSeconds) > 0.2
        ? parsed
        : maxSeconds;
    return { bytes: trimmed, durationSeconds };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function interactionReady(snapshot: OmniInteractionSnapshot): boolean {
  if (isTerminalFailure(snapshot.status)) return true;
  if (snapshot.status === "completed") return true;
  const pending = PENDING_STATUSES.has(snapshot.status ?? "");
  if (readOmniVideoPayload(snapshot) && !pending) return true;
  if (snapshot.status && !pending) return true;
  return false;
}

/** Status polls stay outside the start slot so they are not new submissions. */
async function pollOmniVideo(input: {
  client: OmniInteractionsClient;
  initial: OmniInteractionSnapshot;
  pollIntervalMs: number;
  maxPollAttempts: number;
}): Promise<OmniInteractionSnapshot> {
  let current = input.initial;
  let polls = 0;
  while (!interactionReady(current)) {
    polls += 1;
    if (polls > input.maxPollAttempts) {
      throw new Error(
        `Video generation timed out after ${input.maxPollAttempts} polls`
      );
    }
    if (!current.id?.trim()) {
      throw new Error("Video generation did not return an interaction id to poll");
    }
    await sleep(input.pollIntervalMs);
    current = await input.client.get(current.id);
  }
  if (isTerminalFailure(current.status)) {
    throw new Error(omniInteractionErrorMessage(current));
  }
  return current;
}

function googleInteractionsClient(ai: GoogleGenAI): OmniInteractionsClient {
  return {
    create(params) {
      return ai.interactions.create(params) as Promise<OmniInteractionSnapshot>;
    },
    get(id) {
      return ai.interactions.get(id) as Promise<OmniInteractionSnapshot>;
    },
  };
}

async function defaultGenerate(
  input: {
    model: string;
    prompt: string;
    imageBytes: Buffer;
    imageMimeType: string;
    config: VeoVideoConfig;
  },
  extras: {
    interactions?: OmniInteractionsClient;
    trimMp4?: VeoMp4Trim;
  } = {}
): Promise<GeneratedVeoVideo> {
  const startedMs = Date.now();
  const ai = extras.interactions
    ? undefined
    : new GoogleGenAI({ apiKey: input.config.apiKey });
  const client =
    extras.interactions ?? googleInteractionsClient(ai as GoogleGenAI);
  const request = buildOmniImageToVideoRequest(input);
  const scope = veoStartQueueKey(input.config.apiKey, input.model);
  const reserved = await reserveVeoDailySubmission({ scope });
  if (!reserved.ok) {
    throw new VeoDailyBudgetExceededError(reserved.snapshot, reserved.reason);
  }

  let submitted = false;
  let snapshot: OmniInteractionSnapshot;
  try {
    const started = await withVeoStartSlot(scope, async () => {
      submitted = true;
      // One interactions.create per click. Do not retry this call on 404/429/5xx.
      return client.create(request);
    });
    snapshot = await pollOmniVideo({
      client,
      initial: started,
      pollIntervalMs: input.config.pollIntervalMs,
      maxPollAttempts: input.config.maxPollAttempts,
    });
  } catch (err) {
    if (!submitted) {
      await releaseVeoDailyReservation({
        scope,
        day: reserved.snapshot.budgetDay,
        reservationId: reserved.reservationId,
      });
    }
    throw err;
  }

  const video = readOmniVideoPayload(snapshot);
  if (!video) {
    const elapsedMs = Date.now() - startedMs;
    console.info(
      "[veo-video-generate] empty",
      JSON.stringify(
        redactedVeoRequestLog({
          model: input.model,
          durationSeconds: input.config.durationSeconds,
          aspectRatio: input.config.aspectRatio,
          resolution: input.config.resolution,
          generateAudio: input.config.generateAudio,
          imageMimeType: input.imageMimeType,
          imageBytes: input.imageBytes,
          prompt: input.prompt,
          elapsedMs,
        })
      )
    );
    throw new Error("Video generation completed without a video file");
  }

  const downloaded = video.data
    ? {
        bytes: Buffer.from(video.data, "base64"),
        mimeType: video.mime_type || "video/mp4",
      }
    : await downloadVideoUri({
        uri: video.uri as string,
        apiKey: input.config.apiKey,
        mimeType: video.mime_type,
      });

  const trim = extras.trimMp4 ?? trimMp4ToMaxSeconds;
  const trimmed = await trim(downloaded.bytes, input.config.durationSeconds);

  return {
    bytes: trimmed.bytes,
    sourceBytes: downloaded.bytes,
    mimeType: downloaded.mimeType,
    durationSeconds:
      trimmed.durationSeconds > 0 ? trimmed.durationSeconds : undefined,
    model: input.model,
    provider: "veo",
    promptUsed: input.prompt,
    resolution: input.config.resolution,
    aspectRatio: omniAspectRatio(input.config.aspectRatio),
  };
}

/**
 * Image-to-video via Gemini Omni Flash. Returns MP4 bytes — does not upload.
 * Provider id stays "veo" so the existing studio switch keeps working.
 */
export async function generateVeoVideo(
  input: VeoVideoGenerateInput,
  deps: VeoVideoGenerateDeps = {}
): Promise<GeneratedVeoVideo> {
  const prompt = input.prompt.trim();
  if (!prompt) {
    throw new Error("Video generation requires a non-empty visual prompt");
  }
  if (!input.imageBytes.length) {
    throw new Error("Video generation requires source image bytes");
  }

  const config = deps.config;
  if (!config?.apiKey?.trim()) {
    throw new Error("GEMINI_API_KEY is required when MM_VIDEO_PROVIDER=veo");
  }
  if (!config.model.trim()) {
    throw new Error("Video model is required");
  }

  const resolved: VeoVideoConfig = {
    ...config,
    pollIntervalMs: config.pollIntervalMs || DEFAULT_POLL_MS,
    maxPollAttempts: config.maxPollAttempts || DEFAULT_MAX_POLLS,
  };

  if (deps.generate) {
    return deps.generate({
      model: config.model,
      prompt,
      imageBytes: input.imageBytes,
      imageMimeType: input.imageMimeType || "image/png",
      config: resolved,
    });
  }

  return defaultGenerate(
    {
      model: config.model,
      prompt,
      imageBytes: input.imageBytes,
      imageMimeType: input.imageMimeType || "image/png",
      config: resolved,
    },
    { interactions: deps.interactions, trimMp4: deps.trimMp4 }
  );
}

export function resolveVeoPollConfig(): {
  pollIntervalMs: number;
  maxPollAttempts: number;
} {
  const pollRaw = Number(process.env.MM_VIDEO_POLL_MS);
  const maxRaw = Number(process.env.MM_VIDEO_MAX_POLLS);
  return {
    pollIntervalMs:
      Number.isFinite(pollRaw) && pollRaw >= 1000 ? pollRaw : DEFAULT_POLL_MS,
    maxPollAttempts:
      Number.isFinite(maxRaw) && maxRaw >= 1 ? maxRaw : DEFAULT_MAX_POLLS,
  };
}
