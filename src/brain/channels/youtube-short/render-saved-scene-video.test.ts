import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { afterEach, before, describe, it } from "node:test";

import { approveAtom, deriveLimitations, lockAtom } from "@/brain/atom";
import { parseFixtureCsv } from "@/brain/content/repository/parse-fixture-csv";
import {
  loadProductionBundle,
  saveProductionBundle,
} from "@/brain/content-studio/bundle-store";
import type { ContentProductionBundle } from "@/brain/content-studio/schemas/format-package";
import { runCoreContentBrain } from "@/brain/pipeline";
import { VEO_VIDEO_MODEL_DEFAULT } from "@/brain/render";
import { VeoEmptyResultError } from "@/brain/render/adapters/veo-generate-response";
import { createAtomRepository } from "@/brain/store";
import { runtimeRoot } from "@/brain/store/paths";

import { setVideoEngineForTests } from "@/brain/render/video-engines";
import type { VideoEngine } from "@/brain/render/video-engines";

import { stopRunpodGpuForAtom } from "./stop-runpod-gpu";
import {
  clearYouTubeShortSavedSceneVideo,
  patchYouTubeShortDurableEdits,
  pollYouTubeShortSavedSceneVideo,
  produceYouTubeShortFormatPackage,
  renderYouTubeShortSavedSceneVideo,
} from "./youtube-short-service";

const sampleSelected = {
  masterTopic: {
    id: "master_test",
    source: "automatic" as const,
    punchline: "How to make clearer marketing decisions with Zynava",
    subheading: "Umbrella",
    rationale: "From fixture",
    evidenceIds: [] as string[],
    confidence: "high" as const,
    safety: { status: "safe" as const, reasons: [] as string[] },
  },
  variation: {
    id: "var_decision",
    angle: "decision_guide" as const,
    punchline: "Decide what to say this month without drowning in ideas",
    subheading: "Decision support",
    brief: "Help operators pick one direction first.",
    audienceProblem: "Too many disconnected content ideas",
    strategicPurpose: "Position as decision partner",
    evidenceIds: [] as string[],
    assumptionIds: [] as string[],
    confidence: "high" as const,
    safety: { status: "safe" as const, reasons: [] as string[] },
  },
};

async function lockedAtomFromFixture() {
  const text = await import("node:fs").then((fs) =>
    fs.readFileSync(
      path.join(process.cwd(), "data/companies/zynava.com/approved.csv"),
      "utf8"
    )
  );
  const context = parseFixtureCsv(text);
  assert.ok(context);
  const brain = await runCoreContentBrain({
    context,
    preferLlm: false,
    selected: sampleSelected,
  });
  assert.equal(brain.ok, true);
  if (!brain.ok) throw new Error("brain failed");
  const limitations = deriveLimitations(brain.atom, null);
  const approved = approveAtom(brain.atom, {
    limitationsAcknowledgement:
      brain.atom.buildStatus === "limited"
        ? {
            acknowledgedAt: new Date().toISOString(),
            limitations:
              limitations.length > 0
                ? limitations
                : ["limited atom acknowledged for video test"],
          }
        : undefined,
  });
  assert.equal(approved.ok, true);
  if (!approved.ok) throw new Error("approve failed");
  const locked = lockAtom(approved.atom);
  assert.equal(locked.ok, true);
  if (!locked.ok) throw new Error("lock failed");
  return locked.atom;
}

describe("renderYouTubeShortSavedSceneVideo (Checkpoint D)", () => {
  const bundlesDir = path.join(runtimeRoot(), "production-bundles");
  const prevRender = process.env.MM_VIDEO_RENDER;
  const prevProvider = process.env.MM_VIDEO_PROVIDER;
  const prevModel = process.env.MM_VIDEO_MODEL;

  before(() => {
    mkdirSync(bundlesDir, { recursive: true });
  });

  afterEach(() => {
    if (prevRender === undefined) delete process.env.MM_VIDEO_RENDER;
    else process.env.MM_VIDEO_RENDER = prevRender;
    if (prevProvider === undefined) delete process.env.MM_VIDEO_PROVIDER;
    else process.env.MM_VIDEO_PROVIDER = prevProvider;
    if (prevModel === undefined) delete process.env.MM_VIDEO_MODEL;
    else process.env.MM_VIDEO_MODEL = prevModel;
  });

  async function seed(
    visualPrompt: string,
    motionPrompt = "She opens the bottle, lifts the glass, drinks, and settles."
  ) {
    const base = await lockedAtomFromFixture();
    const atom = {
      ...base,
      atom_id: `atom_video_${Date.now().toString(36)}`,
      atom_version: 1,
    };
    const repo = createAtomRepository();
    const stored = await repo.save(atom, {
      validationReport: null,
      buildKey: `test|${atom.atom_id}|video`,
    });
    const revision = stored.record_revision;
    const produced = await produceYouTubeShortFormatPackage({
      atom: stored.atom,
      validationReport: null,
      atomRevision: revision,
    });
    assert.equal(produced.ok, true);
    if (!produced.ok) throw new Error("produce failed");

    const sceneId = produced.package.scenes[0]!.id;
    const imageUrl = "http://localhost:3500/api/media/test/scene-still-video.jpg";
    const withImage: ContentProductionBundle = {
      atomId: atom.atom_id,
      atomRevision: revision,
      buildKey: stored.build_key ?? `test|${atom.atom_id}|${revision}`,
      companyId: stored.company_id,
      packages: [
        {
          ...produced.package,
          scenes: produced.package.scenes.map((s) =>
            s.id === sceneId
              ? {
                  ...s,
                  render: {
                    status: "succeeded" as const,
                    assetUrl: imageUrl,
                    assetRef: "localmedia://still-video",
                    updatedAt: new Date().toISOString(),
                  },
                  voice: {
                    status: "succeeded" as const,
                    assetUrl: "http://localhost:3500/api/media/test/keep-voice.wav",
                    assetRef: "localmedia://keep-voice",
                    mimeType: "audio/wav",
                    durationSeconds: 12.69,
                    updatedAt: new Date().toISOString(),
                  },
                }
              : s
          ),
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveProductionBundle(withImage);

    const patched = await patchYouTubeShortDurableEdits({
      atomId: atom.atom_id,
      companyIdHint: stored.company_id,
      edits: {
        scenes: {
          [sceneId]: {
            narration: "DO NOT USE AS VIDEO PROMPT narration",
            visualPrompt,
            motionPrompt,
            onScreenText: "DO NOT USE AS VIDEO PROMPT on screen",
            assetType: "video",
          },
        },
      },
    });
    assert.equal(patched.ok, true);
    if (patched.ok !== true) throw new Error("patch failed");

    return {
      atomId: atom.atom_id,
      companyId: stored.company_id,
      revision,
      sceneId,
      imageUrl,
      visualPrompt,
      motionPrompt,
    };
  }

  function cleanup(atomId: string, revision: number) {
    try {
      rmSync(
        path.join(
          bundlesDir,
          `${atomId.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100)}_r${revision}.json`
        ),
        { force: true }
      );
    } catch {
      /* ignore */
    }
  }

  it("uses durable motionPrompt + still; persists video; leaves render and voice", async () => {
    const {
      atomId,
      companyId,
      revision,
      sceneId,
      imageUrl,
      motionPrompt,
    } = await seed("Slow push-in on the magnesium bottle, soft daylight");
    try {
      process.env.MM_VIDEO_RENDER = "live";
      process.env.MM_VIDEO_PROVIDER = "veo";
      delete process.env.MM_VIDEO_MODEL;
      delete process.env.MM_VIDEO_DURATION_SECONDS;

      let promptSeen = "";
      let stillUrlSeen = "";
      const outcome = await renderYouTubeShortSavedSceneVideo(
        {
          atomId,
          sceneId,
          formatId: "youtube_short",
          companyIdHint: companyId,
        },
        {
          fetchStill: async (url) => {
            stillUrlSeen = url;
            return {
              bytes: Buffer.from("still-png"),
              mimeType: "image/png",
            };
          },
          generateVideo: async (input, cfg) => {
            promptSeen = input.prompt;
            assert.match(input.prompt, new RegExp(motionPrompt.slice(0, 20)));
            assert.doesNotMatch(input.prompt, /DO NOT USE AS VIDEO PROMPT/);
            assert.ok(input.imageBytes.equals(Buffer.from("still-png")));
            assert.equal(cfg.video_provider, "veo");
            assert.equal(cfg.video_model, VEO_VIDEO_MODEL_DEFAULT);
            assert.equal(cfg.resolution, "720p");
            assert.equal(cfg.durationSeconds, 8);
            return {
              status: "generated",
              provider: "veo",
              model: cfg.video_model,
              asset_ref: "memory://video/1",
              prompt_used: input.prompt,
              resolution: cfg.resolution,
              aspectRatio: cfg.aspectRatio,
              bytes: Buffer.from("fake-mp4"),
              mimeType: "video/mp4",
              durationSeconds: 8,
            };
          },
          uploadSceneVideo: async (input) => {
            assert.equal(input.atomId, atomId);
            assert.equal(input.sceneId, sceneId);
            assert.equal(input.mimeType, "video/mp4");
            return {
              assetRef: "localmedia://video1",
              assetUrl: "http://localhost:3500/api/media/test/video1.mp4",
              storageProvider: "local",
              storageFileId: "video1",
              mimeType: input.mimeType,
              bytes: input.bytes.length,
            };
          },
        }
      );

      assert.equal(outcome.ok, true);
      if (outcome.ok !== true) throw new Error("video render failed");
      assert.match(promptSeen, new RegExp(motionPrompt.slice(0, 20)));
      assert.equal(stillUrlSeen, imageUrl);
      assert.equal(outcome.video.status, "succeeded");
      assert.equal(outcome.video.provider, "veo");
      assert.equal(outcome.video.model, VEO_VIDEO_MODEL_DEFAULT);
      assert.match(
        outcome.video.promptUsed ?? "",
        new RegExp(motionPrompt.slice(0, 20))
      );
      assert.equal(
        outcome.video.assetUrl,
        "http://localhost:3500/api/media/test/video1.mp4"
      );
      assert.equal(outcome.video.sourceImageUrl, imageUrl);
      assert.equal(outcome.video.requestedDurationSeconds, 8);
      assert.equal(outcome.video.durationSeconds, 8);

      const reloaded = loadProductionBundle(atomId, revision);
      assert.ok(reloaded);
      const short = reloaded!.packages.find((p) => p.formatId === "youtube_short");
      assert.ok(short && short.formatId === "youtube_short");
      const scene = short!.scenes.find((s) => s.id === sceneId);
      assert.equal(scene?.video?.assetUrl, outcome.video.assetUrl);
      assert.equal(scene?.render?.assetUrl, imageUrl);
      assert.equal(
        scene?.voice?.assetUrl,
        "http://localhost:3500/api/media/test/keep-voice.wav"
      );
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("rejects empty motionPrompt without calling Veo", async () => {
    const seeded = await seed("Plate still", "");
    try {
      process.env.MM_VIDEO_RENDER = "live";
      process.env.MM_VIDEO_PROVIDER = "veo";
      let called = false;
      const outcome = await renderYouTubeShortSavedSceneVideo(
        {
          atomId: seeded.atomId,
          sceneId: seeded.sceneId,
          companyIdHint: seeded.companyId,
        },
        {
          generateVideo: async () => {
            called = true;
            throw new Error("should not run");
          },
        }
      );
      assert.equal(outcome.ok, false);
      if (outcome.ok) throw new Error("expected failure");
      assert.equal(outcome.code, "short_video.empty_motion_prompt");
      assert.equal(called, false);
    } finally {
      cleanup(seeded.atomId, seeded.revision);
    }
  });

  it("refuses to generate over an operator-imported clip", async () => {
    const seeded = await seed("Camera orbit around the product");
    const { atomId, companyId, revision, sceneId } = seeded;
    try {
      const bundle = loadProductionBundle(atomId, revision);
      assert.ok(bundle);
      const short = bundle!.packages.find(
        (p) => p.formatId === "youtube_short"
      );
      assert.ok(short && short.formatId === "youtube_short");
      const withImport: ContentProductionBundle = {
        ...bundle!,
        packages: bundle!.packages.map((p) =>
          p.formatId === "youtube_short"
            ? {
                ...short!,
                scenes: short!.scenes.map((s) =>
                  s.id === sceneId
                    ? {
                        ...s,
                        video: {
                          status: "succeeded" as const,
                          provider: "operator_import",
                          assetUrl: "http://localhost:3500/api/media/test/import.mp4",
                        },
                      }
                    : s
                ),
              }
            : p
        ),
      };
      await saveProductionBundle(withImport);

      let generateCalls = 0;
      const outcome = await renderYouTubeShortSavedSceneVideo(
        {
          atomId,
          sceneId,
          companyIdHint: companyId,
        },
        {
          generateVideo: async () => {
            generateCalls += 1;
            throw new Error("should not run");
          },
        }
      );
      assert.equal(outcome.ok, false);
      if (outcome.ok) throw new Error("expected failure");
      assert.equal(outcome.code, "short_video.imported_clip_current");
      assert.equal(generateCalls, 0);
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("rejects missing still without calling Veo", async () => {
    const seeded = await seed("Camera orbit around the product");
    const { atomId, companyId, revision, sceneId } = seeded;
    try {
      const bundle = loadProductionBundle(atomId, revision);
      assert.ok(bundle);
      const short = bundle!.packages.find(
        (p) => p.formatId === "youtube_short"
      );
      assert.ok(short && short.formatId === "youtube_short");
      const stripped: ContentProductionBundle = {
        ...bundle!,
        packages: bundle!.packages.map((p) =>
          p.formatId === "youtube_short"
            ? {
                ...short!,
                scenes: short!.scenes.map((s) => {
                  if (s.id !== sceneId) return s;
                  const rest = { ...s };
                  delete rest.render;
                  return rest;
                }),
              }
            : p
        ),
      };
      await saveProductionBundle(stripped);

      let generateCalls = 0;
      const outcome = await renderYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          generateVideo: async () => {
            generateCalls += 1;
            throw new Error("should not generate");
          },
        }
      );
      assert.equal(outcome.ok, false);
      if (outcome.ok) throw new Error("expected failure");
      assert.equal(outcome.code, "short_video.missing_still");
      assert.equal(generateCalls, 0);
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("stubs honestly when not live", async () => {
    const { atomId, companyId, revision, sceneId, imageUrl } = await seed(
      "Subtle parallax on the still"
    );
    try {
      delete process.env.MM_VIDEO_RENDER;
      delete process.env.MM_VIDEO_PROVIDER;

      const outcome = await renderYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          fetchStill: async () => ({
            bytes: Buffer.from("still"),
            mimeType: "image/png",
          }),
        }
      );
      assert.equal(outcome.ok, true);
      if (outcome.ok !== true) throw new Error("stub failed");
      assert.equal(outcome.video.status, "stubbed");
      assert.equal(outcome.video.assetUrl, undefined);
      assert.match(outcome.message, /stubbed/i);

      const reloaded = loadProductionBundle(atomId, revision);
      const scene = reloaded?.packages
        .find((p) => p.formatId === "youtube_short")
        ?.scenes.find((s) => s.id === sceneId);
      assert.equal(scene?.video?.status, "stubbed");
      assert.equal(scene?.render?.assetUrl, imageUrl);
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("stale scene revision does not overwrite newer motion edits", async () => {
    const { atomId, companyId, revision, sceneId } = await seed(
      "Original motion for stale race"
    );
    try {
      process.env.MM_VIDEO_RENDER = "live";
      process.env.MM_VIDEO_PROVIDER = "veo";

      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });

      const pending = renderYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          fetchStill: async () => ({
            bytes: Buffer.from("still"),
            mimeType: "image/png",
          }),
          generateVideo: async (input, cfg) => {
            await gate;
            return {
              status: "generated" as const,
              provider: "veo",
              model: cfg.video_model,
              asset_ref: "m",
              prompt_used: input.prompt,
              resolution: cfg.resolution,
              aspectRatio: cfg.aspectRatio,
              bytes: Buffer.from("mp4"),
              mimeType: "video/mp4",
              durationSeconds: 4,
            };
          },
          uploadSceneVideo: async () => ({
            assetRef: "localmedia://stale-veo",
            assetUrl: "http://localhost:3500/api/media/test/stale-veo.mp4",
            storageProvider: "local",
            storageFileId: "stale-veo",
            mimeType: "video/mp4",
            bytes: 3,
          }),
        }
      );

      let midStatus: string | undefined;
      for (let i = 0; i < 50; i++) {
        await new Promise((r) => setTimeout(r, 20));
        const mid = loadProductionBundle(atomId, revision);
        const midScene = mid?.packages
          .find((p) => p.formatId === "youtube_short")
          ?.scenes.find((s) => s.id === sceneId);
        midStatus = midScene?.video?.status;
        if (midStatus === "running") break;
      }
      assert.equal(midStatus, "running");

      const changed = await patchYouTubeShortDurableEdits({
        atomId,
        companyIdHint: companyId,
        edits: {
          scenes: {
            [sceneId]: { motionPrompt: "Changed motion during Veo mid-flight" },
          },
        },
      });
      assert.equal(changed.ok, true);

      release();
      const outcome = await pending;
      assert.equal(outcome.ok, false);
      if (!outcome.ok) {
        assert.equal(outcome.code, "short_video.stale_scene_revision");
      }

      const final = loadProductionBundle(atomId, revision);
      const scene = final?.packages
        .find((p) => p.formatId === "youtube_short")
        ?.scenes.find((s) => s.id === sceneId);
      assert.equal(
        scene?.motionPrompt,
        "Changed motion during Veo mid-flight"
      );
      assert.notEqual(
        scene?.video?.status,
        "succeeded",
        "stale success must not attach as current"
      );
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("succeeds when package has continuity but scene is unlinked (no false stale)", async () => {
    const { atomId, companyId, revision, sceneId, motionPrompt } = await seed(
      "Unlinked character continuity parity still"
    );
    try {
      process.env.MM_VIDEO_RENDER = "live";
      process.env.MM_VIDEO_PROVIDER = "veo";

      const withCharacter = await patchYouTubeShortDurableEdits({
        atomId,
        companyIdHint: companyId,
        edits: {
          primaryCharacter: {
            id: "chr_night",
            name: "Nighttime Woman",
            identityPrompt: "Warm medium-brown skin, messy bun.",
            continuityPrompt:
              "Preserve the same face, messy bun, and amber bottle.",
            status: "draft",
          },
        },
      });
      assert.equal(withCharacter.ok, true);

      const outcome = await renderYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          fetchStill: async () => ({
            bytes: Buffer.from("still"),
            mimeType: "image/png",
          }),
          generateVideo: async (input, cfg) => {
            assert.doesNotMatch(
              input.prompt,
              /Preserve the same face, messy bun/,
              "unlinked scene must not inject package continuity into Veo"
            );
            assert.match(input.prompt, new RegExp(motionPrompt.slice(0, 20)));
            return {
              status: "generated" as const,
              provider: "veo",
              model: cfg.video_model,
              asset_ref: "m",
              prompt_used: input.prompt,
              resolution: cfg.resolution,
              aspectRatio: cfg.aspectRatio,
              bytes: Buffer.from("mp4"),
              mimeType: "video/mp4",
              durationSeconds: 4,
            };
          },
          uploadSceneVideo: async () => ({
            assetRef: "localmedia://unlinked-veo",
            assetUrl: "http://localhost:3500/api/media/test/unlinked-veo.mp4",
            storageProvider: "local",
            storageFileId: "unlinked-veo",
            mimeType: "video/mp4",
            bytes: 3,
          }),
        }
      );
      assert.equal(outcome.ok, true, "must not 409 from prepare/verify mismatch");
      if (!outcome.ok) return;
      assert.equal(outcome.video?.status, "succeeded");

      const scene = loadProductionBundle(atomId, revision)
        ?.packages.find((p) => p.formatId === "youtube_short")
        ?.scenes.find((s) => s.id === sceneId);
      assert.equal(scene?.characterId, undefined);
      assert.equal(scene?.video?.status, "succeeded");
      assert.equal(
        scene?.video?.assetUrl,
        "http://localhost:3500/api/media/test/unlinked-veo.mp4"
      );
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("maps Veo RESOURCE_EXHAUSTED quota to 429 instead of 502", async () => {
    const { atomId, companyId, revision, sceneId } = await seed(
      "Quota reject still"
    );
    try {
      process.env.MM_VIDEO_RENDER = "live";
      process.env.MM_VIDEO_PROVIDER = "veo";

      const outcome = await renderYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          fetchStill: async () => ({
            bytes: Buffer.from("still"),
            mimeType: "image/png",
          }),
          generateVideo: async () => {
            throw new Error(
              '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details.","status":"RESOURCE_EXHAUSTED"}}'
            );
          },
        }
      );
      assert.equal(outcome.ok, false);
      if (outcome.ok) throw new Error("expected quota failure");
      assert.equal(outcome.status, 429);
      assert.equal(outcome.code, "short_video.provider_quota_exceeded");
      assert.equal(
        outcome.error,
        "Veo quota exceeded on GEMINI_API_KEY — check plan/billing"
      );
      assert.doesNotMatch(outcome.error, /RESOURCE_EXHAUSTED/);
      assert.equal(outcome.video?.error?.code, "short_video.provider_quota_exceeded");
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("maps structured audio RAI to audio_processing_failed with its own retry counter", async () => {
    const { atomId, companyId, revision, sceneId } = await seed(
      "Audio processing still"
    );
    try {
      process.env.MM_VIDEO_RENDER = "live";
      process.env.MM_VIDEO_PROVIDER = "veo";
      const audioReason =
        "We encountered an issue with the audio for your prompt, which means we could not create your video.";

      const failAudio = () =>
        renderYouTubeShortSavedSceneVideo(
          { atomId, sceneId, companyIdHint: companyId },
          {
            fetchStill: async () => ({
              bytes: Buffer.from("still"),
              mimeType: "image/png",
            }),
            generateVideo: async () => {
              throw new VeoEmptyResultError({
                kind: "audio_processing_failed",
                providerReason: audioReason,
                raiMediaFilteredCount: 1,
                raiMediaFilteredReasons: [audioReason],
              });
            },
          }
        );

      const first = await failAudio();
      assert.equal(first.ok, false);
      if (first.ok) throw new Error("expected first audio fail");
      assert.equal(first.status, 422);
      assert.equal(first.code, "short_video.audio_processing_failed");
      assert.match(first.error, /audio-processing/i);
      assert.doesNotMatch(first.error, /blocked this still or prompt/i);
      assert.equal(first.video?.error?.retryable, true);
      assert.equal(first.video?.latestAttempt?.audioProcessingAttempts, 1);
      assert.equal(first.video?.latestAttempt?.emptyGenerationAttempts, undefined);
      assert.match(first.video?.error?.providerReason ?? "", /audio for your prompt/);

      const second = await failAudio();
      assert.equal(second.ok, false);
      if (second.ok) throw new Error("expected second audio fail");
      assert.equal(second.code, "short_video.audio_processing_failed");
      assert.equal(second.video?.error?.retryable, false);
      assert.equal(second.video?.latestAttempt?.audioProcessingAttempts, 2);
      assert.equal(
        second.video?.latestAttempt?.emptyGenerationAttempts,
        undefined
      );
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("keeps lastSuccessfulAsset after two consecutive Veo failures", async () => {
    const { atomId, companyId, revision, sceneId } = await seed(
      "Keep last good clip still"
    );
    try {
      process.env.MM_VIDEO_RENDER = "live";
      process.env.MM_VIDEO_PROVIDER = "veo";
      const goodUrl = "http://localhost:3500/api/media/test/keep-good.mp4";

      const generated = await renderYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          fetchStill: async () => ({
            bytes: Buffer.from("still"),
            mimeType: "image/png",
          }),
          generateVideo: async (input, cfg) => ({
            status: "generated",
            provider: "veo",
            model: cfg.video_model,
            asset_ref: "m",
            prompt_used: input.prompt,
            resolution: cfg.resolution,
            aspectRatio: cfg.aspectRatio,
            bytes: Buffer.from("mp4"),
            mimeType: "video/mp4",
            durationSeconds: 4,
          }),
          uploadSceneVideo: async () => ({
            assetRef: "localmedia://keep-good",
            assetUrl: goodUrl,
            storageProvider: "local",
            storageFileId: "keep-good",
            mimeType: "video/mp4",
            bytes: 3,
          }),
        }
      );
      assert.equal(generated.ok, true);

      const failOnce = async () =>
        renderYouTubeShortSavedSceneVideo(
          { atomId, sceneId, companyIdHint: companyId },
          {
            fetchStill: async () => ({
              bytes: Buffer.from("still"),
              mimeType: "image/png",
            }),
            generateVideo: async () => {
              throw new Error("Veo returned no generated video");
            },
          }
        );

      const firstFail = await failOnce();
      assert.equal(firstFail.ok, false);
      if (firstFail.ok) throw new Error("expected first fail");
      assert.equal(firstFail.status, 422);
      assert.equal(firstFail.video?.status, "failed");
      assert.equal(firstFail.video?.assetUrl, undefined);
      assert.equal(firstFail.video?.lastSuccessfulAsset?.assetUrl, goodUrl);
      assert.equal(firstFail.video?.error?.retryable, true);

      const secondFail = await failOnce();
      assert.equal(secondFail.ok, false);
      if (secondFail.ok) throw new Error("expected second fail");
      assert.equal(secondFail.video?.lastSuccessfulAsset?.assetUrl, goodUrl);
      assert.equal(secondFail.video?.error?.retryable, false);
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("clear omits scene.video and best-effort deletes storage", async () => {
    const { atomId, companyId, revision, sceneId } = await seed(
      "Gentle rack focus"
    );
    try {
      process.env.MM_VIDEO_RENDER = "live";
      process.env.MM_VIDEO_PROVIDER = "veo";

      const generated = await renderYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          fetchStill: async () => ({
            bytes: Buffer.from("still"),
            mimeType: "image/png",
          }),
          generateVideo: async (input, cfg) => ({
            status: "generated",
            provider: "veo",
            model: cfg.video_model,
            asset_ref: "m",
            prompt_used: input.prompt,
            resolution: cfg.resolution,
            aspectRatio: cfg.aspectRatio,
            bytes: Buffer.from("mp4"),
            mimeType: "video/mp4",
            durationSeconds: 4,
          }),
          uploadSceneVideo: async () => ({
            assetRef: "localmedia://vdel",
            assetUrl: "http://localhost:3500/api/media/test/vdel.mp4",
            storageProvider: "local",
            storageFileId: "vdel",
            mimeType: "video/mp4",
            bytes: 3,
          }),
        }
      );
      assert.equal(generated.ok, true);

      let deletedId = "";
      const cleared = await clearYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          deleteSceneVideo: async (id) => {
            const mid = loadProductionBundle(atomId, revision)
              ?.packages.find((p) => p.formatId === "youtube_short")
              ?.scenes.find((s) => s.id === sceneId);
            assert.equal(mid?.video, undefined);
            deletedId = id;
            return { ok: true };
          },
        }
      );
      assert.equal(cleared.ok, true);
      if (cleared.ok !== true) throw new Error("clear failed");
      assert.equal(deletedId, "vdel");
      assert.equal(cleared.storageDeleteAttempted, true);
      assert.equal(cleared.storageDeleteOk, true);

      const scene = loadProductionBundle(atomId, revision)
        ?.packages.find((p) => p.formatId === "youtube_short")
        ?.scenes.find((s) => s.id === sceneId);
      assert.equal(scene?.video, undefined);
      assert.ok(scene?.render?.assetUrl);
      assert.ok(scene?.voice?.assetUrl);
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("H3 async submit persists prompt_id and poll finalizes the clip", async () => {
    const { atomId, companyId, revision, sceneId } = await seed(
      "H3 async still plate"
    );
    const engine: VideoEngine = {
      id: "runpod-comfy",
      async healthCheck() {
        return { ok: true, runtime: { engine: "runpod-comfy" } };
      },
      normalizeDuration(targetSeconds) {
        return { requestedSeconds: targetSeconds || 8, frames: 141 };
      },
      async submit() {
        return {
          kind: "accepted",
          jobId: "prompt-h3-async-1",
          runtime: { engine: "runpod-comfy" },
        };
      },
      async getStatus() {
        return { state: "succeeded" };
      },
      async getResult() {
        return {
          status: "generated",
          provider: "runpod-comfy",
          model: "minimax-h3-i2v",
          asset_ref: "memory://video/1",
          prompt_used: "motion",
          resolution: "9:16",
          aspectRatio: "9:16",
          bytes: Buffer.from("h3-mp4"),
          mimeType: "video/mp4",
          durationSeconds: 8,
        };
      },
      classifyError(err) {
        return {
          status: 502,
          code: "short_video.comfy_failed",
          message: err instanceof Error ? err.message : "fail",
          retryable: true,
          providerReason: "fail",
        };
      },
    };
    try {
      process.env.MM_VIDEO_RENDER = "live";
      process.env.MM_VIDEO_PROVIDER = "runpod-comfy";
      const submitted = await renderYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          engine,
          fetchStill: async () => ({
            bytes: Buffer.from("still"),
            mimeType: "image/png",
          }),
        }
      );
      assert.equal(submitted.ok, true);
      if (submitted.ok !== true) throw new Error("submit failed");
      assert.equal(submitted.status, 202);
      assert.equal(submitted.video.status, "running");
      assert.equal(
        submitted.video.latestAttempt?.operationId,
        "prompt-h3-async-1"
      );

      const stopWhileRunning = await stopRunpodGpuForAtom(atomId);
      assert.equal(stopWhileRunning.ok, false);
      if (stopWhileRunning.ok) throw new Error("expected gpu busy");
      assert.equal(stopWhileRunning.code, "short_video.gpu_busy");

      const finalized = await pollYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          engine,
          uploadSceneVideo: async (input) => ({
            assetRef: "localmedia://h3",
            assetUrl: "http://localhost:3500/api/media/test/h3.mp4",
            storageProvider: "local",
            storageFileId: "h3",
            mimeType: input.mimeType,
            bytes: input.bytes.length,
          }),
        }
      );
      assert.equal(finalized.ok, true);
      if (finalized.ok !== true) throw new Error("poll failed");
      assert.equal(finalized.video.status, "succeeded");
      assert.equal(finalized.video.provider, "runpod-comfy");
      assert.equal(
        finalized.video.latestAttempt?.operationId,
        "prompt-h3-async-1"
      );
    } finally {
      cleanup(atomId, revision);
    }
  });

  it("a failing H3 engine never calls generateVideo", async () => {
    const { atomId, companyId, revision, sceneId } = await seed(
      "No silent Veo fallback"
    );
    let veoCalled = false;
    const restore = setVideoEngineForTests("runpod-comfy", {
      id: "runpod-comfy",
      async healthCheck() {
        return { ok: true, runtime: { engine: "runpod-comfy" } };
      },
      normalizeDuration(targetSeconds) {
        return { requestedSeconds: targetSeconds || 8 };
      },
      async submit() {
        throw new Error("H3 failed on purpose");
      },
      async getStatus() {
        return { state: "unknown" };
      },
      async getResult() {
        throw new Error("not used");
      },
      classifyError(err) {
        return {
          status: 502,
          code: "short_video.comfy_failed",
          message: err instanceof Error ? err.message : "fail",
          retryable: true,
          providerReason: "fail",
        };
      },
    });
    try {
      process.env.MM_VIDEO_RENDER = "live";
      process.env.MM_VIDEO_PROVIDER = "runpod-comfy";
      const outcome = await renderYouTubeShortSavedSceneVideo(
        { atomId, sceneId, companyIdHint: companyId },
        {
          fetchStill: async () => ({
            bytes: Buffer.from("still"),
            mimeType: "image/png",
          }),
          generateVideo: async () => {
            veoCalled = true;
            throw new Error("Veo must not run");
          },
        }
      );
      assert.equal(outcome.ok, false);
      if (outcome.ok) throw new Error("expected H3 failure");
      assert.equal(outcome.code, "short_video.comfy_failed");
      assert.equal(veoCalled, false);
    } finally {
      restore();
      cleanup(atomId, revision);
    }
  });
});
