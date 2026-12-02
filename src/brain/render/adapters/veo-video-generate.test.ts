import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { VEO_VIDEO_MODEL_DEFAULT } from "../generate-video";
import { resetVeoStartQueuesForTests } from "./veo-start-queue";
import {
  buildOmniImageToVideoRequest,
  generateVeoVideo,
  omniStoredVideoFfmpegTail,
  readOmniVideoPayload,
  type OmniInteractionSnapshot,
  type OmniInteractionsClient,
  type VeoVideoConfig,
} from "./veo-video-generate";

function testConfig(overrides: Partial<VeoVideoConfig> = {}): VeoVideoConfig {
  return {
    apiKey: "test-key",
    model: VEO_VIDEO_MODEL_DEFAULT,
    resolution: "720p",
    aspectRatio: "9:16",
    durationSeconds: 4,
    pollIntervalMs: 1,
    maxPollAttempts: 3,
    ...overrides,
  };
}

function fakeClient(handlers: {
  create: OmniInteractionsClient["create"];
  get?: OmniInteractionsClient["get"];
}): {
  client: OmniInteractionsClient;
  state: { creates: number; gets: number };
} {
  const state = { creates: 0, gets: 0 };
  return {
    state,
    client: {
      async create(params) {
        state.creates += 1;
        return handlers.create(params);
      },
      async get(id) {
        state.gets += 1;
        if (!handlers.get) throw new Error(`unexpected poll ${id}`);
        return handlers.get(id);
      },
    },
  };
}

describe("buildOmniImageToVideoRequest", () => {
  const imageBytes = Buffer.from("fake-png-bytes");

  it("sends an image plus motion prompt on the Interactions API", () => {
    const req = buildOmniImageToVideoRequest({
      model: VEO_VIDEO_MODEL_DEFAULT,
      prompt: "Slow camera push-in.",
      imageBytes,
      imageMimeType: "image/png",
      config: testConfig(),
    });

    assert.equal(req.model, "gemini-omni-1.1-flash");
    assert.deepEqual(req.input[0], {
      type: "image",
      data: imageBytes.toString("base64"),
      mime_type: "image/png",
    });
    assert.deepEqual(req.input[1], {
      type: "text",
      text: "Slow camera push-in.",
    });
    assert.deepEqual(req.generation_config, {
      video_config: { task: "image_to_video" },
    });
    assert.deepEqual(req.response_format, {
      type: "video",
      aspect_ratio: "9:16",
      resolution: "720p",
    });
    const wire = JSON.stringify(req);
    assert.equal(wire.includes("generateAudio"), false);
    const stored = omniStoredVideoFfmpegTail(4).join(" ");
    assert.match(stored, /0:a\?/);
    assert.doesNotMatch(stored, /-an/);
    assert.equal(wire.includes("veo-3.1"), false);
    assert.equal(wire.includes("duration"), false);
  });

  it("keeps jpeg input and portrait 9:16, including when aspect is not 16:9", () => {
    const req = buildOmniImageToVideoRequest({
      model: VEO_VIDEO_MODEL_DEFAULT,
      prompt: "Blink once.",
      imageBytes,
      imageMimeType: "image/jpeg",
      config: testConfig({ aspectRatio: "4:5", durationSeconds: 6 }),
    });
    assert.equal(req.input[0]?.type, "image");
    if (req.input[0]?.type === "image") {
      assert.equal(req.input[0].mime_type, "image/jpeg");
    }
    assert.equal(req.response_format.aspect_ratio, "9:16");
  });
});

describe("readOmniVideoPayload", () => {
  it("reads inline video bytes and a REST step fallback", () => {
    assert.equal(
      readOmniVideoPayload({
        status: "completed",
        output_video: { data: "AAAA", mime_type: "video/mp4" },
      })?.data,
      "AAAA"
    );
    assert.equal(
      readOmniVideoPayload({
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [{ type: "video", data: "BBBB", mime_type: "video/mp4" }],
          },
        ],
      })?.data,
      "BBBB"
    );
  });
});

describe("generateVeoVideo interactions", () => {
  const prevBudget = process.env.MM_VEO_DAILY_SUBMISSION_BUDGET;
  const prevGap = process.env.MM_VEO_MIN_START_GAP_MS;

  afterEach(() => {
    resetVeoStartQueuesForTests();
    if (prevBudget === undefined) delete process.env.MM_VEO_DAILY_SUBMISSION_BUDGET;
    else process.env.MM_VEO_DAILY_SUBMISSION_BUDGET = prevBudget;
    if (prevGap === undefined) delete process.env.MM_VEO_MIN_START_GAP_MS;
    else process.env.MM_VEO_MIN_START_GAP_MS = prevGap;
  });

  function quietBudget() {
    process.env.MM_VEO_DAILY_SUBMISSION_BUDGET = "0";
    process.env.MM_VEO_MIN_START_GAP_MS = "0";
    resetVeoStartQueuesForTests();
  }

  it("returns trimmed bytes from a completed interaction without polling", async () => {
    quietBudget();
    const raw = Buffer.from("raw-mp4");
    const trimmed = Buffer.from("trimmed-mp4");
    let trimCalls = 0;
    const harness = fakeClient({
      async create() {
        return {
          id: "ix_1",
          status: "completed",
          output_video: {
            data: raw.toString("base64"),
            mime_type: "video/mp4",
          },
        };
      },
    });

    const result = await generateVeoVideo(
      {
        prompt: "Slow push in.",
        imageBytes: Buffer.from("still"),
        imageMimeType: "image/png",
      },
      {
        config: testConfig(),
        interactions: harness.client,
        trimMp4: async (bytes, maxSeconds) => {
          trimCalls += 1;
          assert.equal(maxSeconds, 4);
          assert.ok(bytes.equals(raw));
          return { bytes: trimmed, durationSeconds: 4 };
        },
      }
    );

    assert.equal(harness.state.creates, 1);
    assert.equal(harness.state.gets, 0);
    assert.equal(trimCalls, 1);
    assert.ok(result.bytes.equals(trimmed));
    assert.equal(result.durationSeconds, 4);
    assert.equal(result.aspectRatio, "9:16");
    assert.equal(result.model, "gemini-omni-1.1-flash");
    assert.equal(result.provider, "veo");
  });

  it("polls until completed and does not create a second job", async () => {
    quietBudget();
    const raw = Buffer.from("polled-mp4");
    let gets = 0;
    const harness = fakeClient({
      async create() {
        return { id: "ix_poll", status: "in_progress" };
      },
      async get(id) {
        gets += 1;
        assert.equal(id, "ix_poll");
        if (gets === 1) return { id, status: "in_progress" };
        return {
          id,
          status: "completed",
          output_video: { data: raw.toString("base64"), mime_type: "video/mp4" },
        };
      },
    });

    const result = await generateVeoVideo(
      {
        prompt: "Hold still.",
        imageBytes: Buffer.from("still"),
        imageMimeType: "image/jpeg",
      },
      {
        config: testConfig(),
        interactions: harness.client,
        trimMp4: async (bytes) => ({ bytes, durationSeconds: 4 }),
      }
    );

    assert.equal(harness.state.creates, 1);
    assert.equal(harness.state.gets, 2);
    assert.ok(result.bytes.equals(raw));
  });

  it("surfaces a failed interaction message and does not create again", async () => {
    quietBudget();
    const harness = fakeClient({
      async create() {
        return {
          id: "ix_fail",
          status: "failed",
          error: { message: "404 NOT_FOUND: models/veo-3.1-lite-generate-preview is no longer available." },
        } satisfies OmniInteractionSnapshot;
      },
    });

    await assert.rejects(
      () =>
        generateVeoVideo(
          {
            prompt: "Pan left.",
            imageBytes: Buffer.from("still"),
            imageMimeType: "image/png",
          },
          {
            config: testConfig(),
            interactions: harness.client,
            trimMp4: async () => {
              throw new Error("trim must not run");
            },
          }
        ),
      /no longer available/
    );
    assert.equal(harness.state.creates, 1);
    assert.equal(harness.state.gets, 0);
  });

  it("does not retry a thrown start error inside the same request", async () => {
    quietBudget();
    const harness = fakeClient({
      async create() {
        throw new Error(
          "404 NOT_FOUND: models/veo-3.1-lite-generate-preview is no longer available."
        );
      },
    });

    await assert.rejects(
      () =>
        generateVeoVideo(
          {
            prompt: "Pan left.",
            imageBytes: Buffer.from("still"),
            imageMimeType: "image/png",
          },
          { config: testConfig(), interactions: harness.client }
        ),
      /no longer available/
    );
    assert.equal(harness.state.creates, 1);
    assert.equal(harness.state.gets, 0);
  });
});
