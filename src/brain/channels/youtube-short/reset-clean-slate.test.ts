import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { before, describe, it } from "node:test";

import { approveAtom, deriveLimitations, lockAtom } from "@/brain/atom";
import { parseFixtureCsv } from "@/brain/content/repository/parse-fixture-csv";
import { runCoreContentBrain } from "@/brain/pipeline";
import { youtubeVideoAdapter } from "@/brain/content-studio/adapters/youtube-video-adapter";
import {
  loadProductionBundle,
  saveProductionBundle,
} from "@/brain/content-studio/bundle-store";
import { YOUTUBE_VIDEO_FORMAT } from "@/brain/content-studio/platform-registry";
import type {
  ContentProductionBundle,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";
import { createAtomRepository } from "@/brain/store";
import { runtimeRoot } from "@/brain/store/paths";
import { shortHasDurableEdits } from "@/components/dashboard/content/hooks/use-atom-content-studio/package-edit-helpers";

import { patchYouTubeShortDurableEdits } from "./patch-durable-edits";
import {
  persistShortPackageMutation,
  readStudioGeneration,
  StalePackagePersistError,
} from "./persist-short-package";
import {
  CLEAN_SLATE_SHELL_PLACEHOLDER,
  resetShortPackageToCleanSlate,
} from "./reset-clean-slate";
import { prepareSceneRender } from "./render-saved-scene-image/prepare-scene-render";
import { prepareSceneVoice } from "./render-saved-scene-voice/prepare-scene-voice";
import { SHORT_RENDER_ERROR_CODES } from "./render-errors";
import { produceYouTubeShortFormatPackage } from "./youtube-short-service";
import { YOUTUBE_SHORT_SCENE_COUNT_MIN } from "./youtube-short-draft";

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
                : ["limited atom acknowledged for clean-slate test"],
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

describe("Studio clean-slate Reset", () => {
  const bundlesDir = path.join(runtimeRoot(), "production-bundles");

  before(() => {
    mkdirSync(bundlesDir, { recursive: true });
  });

  async function seedRichShort() {
    const base = await lockedAtomFromFixture();
    const atom = {
      ...base,
      atom_id: `atom_cleanslate_${Date.now().toString(36)}`,
      atom_version: 1,
    };
    const repo = createAtomRepository();
    const stored = await repo.save(atom, {
      validationReport: null,
      buildKey: `test|${atom.atom_id}|cleanslate`,
    });
    const revision = stored.record_revision;

    const produced = await produceYouTubeShortFormatPackage({
      atom: stored.atom,
      validationReport: null,
      atomRevision: revision,
    });
    assert.equal(produced.ok, true);
    if (!produced.ok) throw new Error("produce failed");

    const video = await youtubeVideoAdapter.produce({
      atom: stored.atom,
      validationReport: null,
      atomRevision: revision,
      buildKey: stored.build_key ?? `test|${atom.atom_id}|${revision}`,
      forceRegenerate: true,
      format: YOUTUBE_VIDEO_FORMAT,
    });

    const short = produced.package;
    const scene0 = short.scenes[0]!;
    const priorSceneIds = short.scenes.map((s) => s.id);

    const initialBundle: ContentProductionBundle = {
      atomId: atom.atom_id,
      atomRevision: revision,
      buildKey: stored.build_key ?? `test|${atom.atom_id}|${revision}`,
      companyId: stored.company_id,
      packages: [short, video],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveProductionBundle(initialBundle);

    const withManual = await patchYouTubeShortDurableEdits({
      atomId: atom.atom_id,
      companyIdHint: stored.company_id,
      edits: {
        globalVisualStyle: "Nightline look",
        primaryCharacter: {
          id: "char_nightline",
          name: "Nightline Woman",
          identityPrompt: "A news anchor identity",
          continuityPrompt: "Keep face consistent",
          status: "draft",
        },
        scenes: {
          [scene0.id]: {
            visualPrompt: "PRIOR_VISUAL_FRAGMENT_xyz",
            narration: "PRIOR_NARRATION_FRAGMENT_xyz",
            onScreenText: "PRIOR_OST",
            motionPrompt: "PRIOR_MOTION",
            assetType: "image",
            characterId: "char_nightline",
          },
        },
      },
    });
    assert.equal(withManual.ok, true);
    if (!withManual.ok) throw new Error("manual patch failed");

    const dirtyPkg: YouTubeShortFormatPackage = {
      ...withManual.package,
      scenes: withManual.package.scenes.map((s, i) =>
        i === 0
          ? {
              ...s,
              render: {
                status: "succeeded",
                assetUrl: "https://cdn.example/prior-still.jpg",
                assetRef: "ref_prior_still",
                storageFileId: "file_prior_still",
                storageProvider: "imagekit",
                updatedAt: new Date().toISOString(),
              },
              voice: {
                status: "succeeded",
                assetUrl: "https://cdn.example/prior-voice.mp3",
                assetRef: "ref_prior_voice",
                storageFileId: "file_prior_voice",
                storageProvider: "imagekit",
                durationSeconds: 12,
                updatedAt: new Date().toISOString(),
              },
            }
          : s
      ),
      finalShort: {
        status: "succeeded",
        assetUrl: "https://cdn.example/prior-final.mp4",
        assetRef: "ref_prior_final",
        storageFileId: "file_prior_final",
        storageProvider: "imagekit",
        updatedAt: new Date().toISOString(),
      },
    };

    const bundle: ContentProductionBundle = {
      ...withManual.bundle,
      packages: withManual.bundle.packages.map((p) =>
        p.formatId === "youtube_short" ? dirtyPkg : p
      ),
      updatedAt: new Date().toISOString(),
    };
    await saveProductionBundle(bundle);

    return {
      atomId: atom.atom_id,
      companyId: stored.company_id,
      revision,
      priorSceneIds,
      priorTitle: dirtyPkg.title,
      priorPromptFragments: [
        "PRIOR_VISUAL_FRAGMENT_xyz",
        "PRIOR_NARRATION_FRAGMENT_xyz",
        "Nightline Woman",
        "https://cdn.example/prior-still.jpg",
        "ref_prior_final",
        "file_prior_voice",
      ],
      videoSnapshot: JSON.stringify(video),
      dirtyPkg,
    };
  }

  it("allow-list helper builds empty Manual slate with durable edits", () => {
    const base = {
      id: "pkg_s",
      atomId: "a1",
      atomRevision: 1,
      formatId: "youtube_short" as const,
      status: "draft" as const,
      title: "Keep Title",
      durationSeconds: 20,
      aspectRatio: "9:16" as const,
      hook: "Keep hook",
      voiceoverPrompt: "old vo",
      imagePrompt: "old image",
      script: "old script",
      globalVisualStyle: "styled",
      primaryCharacter: {
        id: "c1",
        name: "Old",
        identityPrompt: "id",
        continuityPrompt: "cont",
        status: "draft" as const,
      },
      scenes: [
        {
          id: "old_a",
          order: 0,
          durationSeconds: 10,
          narration: "n",
          onScreenText: "o",
          visualPrompt: "v",
          motionPrompt: "m",
          assetType: "image" as const,
        },
        {
          id: "old_b",
          order: 1,
          durationSeconds: 10,
          narration: "",
          onScreenText: "",
          visualPrompt: "",
          motionPrompt: "",
          assetType: "image" as const,
        },
      ],
      caption: "",
      audienceAction: "act",
      brandBridge: "",
      disclaimer: "",
      evidenceRefs: [],
      unresolvedResearch: [],
      warnings: [],
      generation: {
        templateVersion: "t",
        adapterVersion: "t",
        idempotencyKey: "k",
      },
      finalShort: {
        status: "succeeded" as const,
        assetUrl: "https://x/y.mp4",
        updatedAt: new Date().toISOString(),
      },
      studioGeneration: 2,
    } satisfies YouTubeShortFormatPackage;

    const { package: next, selectedSceneIdHint } =
      resetShortPackageToCleanSlate(base);
    assert.equal(next.scenes.length, YOUTUBE_SHORT_SCENE_COUNT_MIN);
    assert.equal(selectedSceneIdHint, next.scenes[0]!.id);
    assert.ok(!next.scenes.some((s) => s.id === "old_a" || s.id === "old_b"));
    assert.equal(next.primaryCharacter, undefined);
    assert.equal(next.finalShort, undefined);
    assert.equal(next.title, "Keep Title");
    assert.equal(next.imagePrompt, CLEAN_SLATE_SHELL_PLACEHOLDER);
    assert.equal(
      next.generatedBaseline?.imagePrompt,
      CLEAN_SLATE_SHELL_PLACEHOLDER
    );
    assert.equal(next.durableEdits?.globalVisualStyle, "");
    assert.equal(Object.keys(next.durableEdits?.scenes ?? {}).length, 2);
    assert.equal(next.studioGeneration, 3);
    assert.equal(shortHasDurableEdits(next), true);
    for (const scene of next.scenes) {
      assert.equal(scene.visualPrompt, "");
      assert.equal(scene.narration, "");
      assert.equal(scene.render, undefined);
      assert.equal(scene.voice, undefined);
      assert.equal(scene.characterId, undefined);
    }
  });

  it("resetCleanSlate persists Manual-on-reload slate; sibling Video unchanged", async () => {
    const seeded = await seedRichShort();
    const wiped = await patchYouTubeShortDurableEdits({
      atomId: seeded.atomId,
      companyIdHint: seeded.companyId,
      resetCleanSlate: true,
    });
    assert.equal(wiped.ok, true);
    if (!wiped.ok) return;

    assert.equal(wiped.package.scenes.length, YOUTUBE_SHORT_SCENE_COUNT_MIN);
    assert.equal(shortHasDurableEdits(wiped.package), true);
    assert.ok(wiped.selectedSceneIdHint);
    assert.equal(wiped.package.title, seeded.priorTitle);
    assert.equal(wiped.package.primaryCharacter, undefined);
    assert.equal(wiped.package.finalShort, undefined);

    const serialized = JSON.stringify(wiped.package);
    for (const frag of seeded.priorPromptFragments) {
      assert.ok(
        !serialized.includes(frag),
        `clean slate still contains prior fragment: ${frag}`
      );
    }
    for (const id of seeded.priorSceneIds) {
      assert.ok(!serialized.includes(id), `prior scene id leaked: ${id}`);
    }

    const video = wiped.bundle.packages.find((p) => p.formatId === "youtube_video");
    assert.ok(video);
    assert.equal(JSON.stringify(video), seeded.videoSnapshot);

    const reloaded = loadProductionBundle(seeded.atomId, seeded.revision);
    assert.ok(reloaded);
    const short = reloaded.packages.find(
      (p): p is YouTubeShortFormatPackage => p.formatId === "youtube_short"
    );
    assert.ok(short);
    assert.equal(shortHasDurableEdits(short), true);
  });

  it("is idempotent with fresh scene ids each time", async () => {
    const seeded = await seedRichShort();
    const first = await patchYouTubeShortDurableEdits({
      atomId: seeded.atomId,
      companyIdHint: seeded.companyId,
      resetCleanSlate: true,
    });
    assert.equal(first.ok, true);
    if (!first.ok) return;
    const ids1 = first.package.scenes.map((s) => s.id).sort();

    const second = await patchYouTubeShortDurableEdits({
      atomId: seeded.atomId,
      companyIdHint: seeded.companyId,
      resetCleanSlate: true,
    });
    assert.equal(second.ok, true);
    if (!second.ok) return;
    const ids2 = second.package.scenes.map((s) => s.id).sort();

    assert.equal(ids2.length, YOUTUBE_SHORT_SCENE_COUNT_MIN);
    assert.notDeepEqual(ids1, ids2);
    assert.ok(
      (second.package.studioGeneration ?? 0) >
        (first.package.studioGeneration ?? 0)
    );
  });

  it("rejects durable PATCH with stale expectedStudioGeneration after clean slate", async () => {
    const seeded = await seedRichShort();
    const beforeGen = readStudioGeneration(seeded.dirtyPkg);

    const wiped = await patchYouTubeShortDurableEdits({
      atomId: seeded.atomId,
      companyIdHint: seeded.companyId,
      resetCleanSlate: true,
    });
    assert.equal(wiped.ok, true);
    if (!wiped.ok) return;
    const cleanSerialized = JSON.stringify(wiped.package);

    const staleEdit = await patchYouTubeShortDurableEdits({
      atomId: seeded.atomId,
      companyIdHint: seeded.companyId,
      expectedStudioGeneration: beforeGen,
      edits: {
        scenes: {
          [seeded.dirtyPkg.scenes[0]!.id]: {
            narration: "SHOULD_NOT_MERGE_AFTER_RESET",
          },
        },
      },
    });
    assert.equal(staleEdit.ok, false);
    if (staleEdit.ok) return;
    assert.equal(staleEdit.status, 409);

    const after = loadProductionBundle(seeded.atomId, seeded.revision);
    assert.ok(after);
    const short = after.packages.find(
      (p): p is YouTubeShortFormatPackage => p.formatId === "youtube_short"
    );
    assert.ok(short);
    assert.equal(JSON.stringify(short), cleanSerialized);
  });

  it("rejects late media persist after clean slate (CAS)", async () => {
    const seeded = await seedRichShort();
    const beforeGen = readStudioGeneration(seeded.dirtyPkg);
    const staleSceneId = seeded.dirtyPkg.scenes[0]!.id;

    const wiped = await patchYouTubeShortDurableEdits({
      atomId: seeded.atomId,
      companyIdHint: seeded.companyId,
      resetCleanSlate: true,
    });
    assert.equal(wiped.ok, true);
    if (!wiped.ok) return;
    const cleanSerialized = JSON.stringify(wiped.package);

    await assert.rejects(
      () =>
        persistShortPackageMutation({
          atomId: seeded.atomId,
          atomRevision: seeded.revision,
          expectedStudioGeneration: beforeGen,
          sceneId: staleSceneId,
          mutate: (latest) => ({
            ...latest,
            title: "SHOULD_NOT_PERSIST",
          }),
        }),
      (err: unknown) => err instanceof StalePackagePersistError
    );

    const after = loadProductionBundle(seeded.atomId, seeded.revision);
    assert.ok(after);
    const short = after.packages.find(
      (p): p is YouTubeShortFormatPackage => p.formatId === "youtube_short"
    );
    assert.ok(short);
    assert.equal(JSON.stringify(short), cleanSerialized);
    assert.notEqual(short.title, "SHOULD_NOT_PERSIST");
  });

  it("Reset to generated after clean slate stays empty; prepare rejects empty scenes", async () => {
    const seeded = await seedRichShort();
    const wiped = await patchYouTubeShortDurableEdits({
      atomId: seeded.atomId,
      companyIdHint: seeded.companyId,
      resetCleanSlate: true,
    });
    assert.equal(wiped.ok, true);
    if (!wiped.ok) return;

    const restored = await patchYouTubeShortDurableEdits({
      atomId: seeded.atomId,
      companyIdHint: seeded.companyId,
      resetToGenerated: true,
    });
    assert.equal(restored.ok, true);
    if (!restored.ok) return;

    for (const scene of restored.package.scenes) {
      assert.equal(scene.visualPrompt, "");
      assert.equal(scene.narration, "");
      assert.equal(scene.render, undefined);
      assert.equal(scene.voice, undefined);
    }
    assert.equal(restored.package.primaryCharacter, undefined);
    assert.equal(restored.package.imagePrompt, CLEAN_SLATE_SHELL_PLACEHOLDER);
    for (const scene of restored.package.scenes) {
      assert.notEqual(scene.visualPrompt, CLEAN_SLATE_SHELL_PLACEHOLDER);
      assert.notEqual(scene.narration, CLEAN_SLATE_SHELL_PLACEHOLDER);
    }

    const sceneId = restored.package.scenes[0]!.id;
    const voicePrep = await prepareSceneVoice({
      atomId: seeded.atomId,
      sceneId,
      companyIdHint: seeded.companyId,
    });
    assert.equal(voicePrep.ok, false);
    if (voicePrep.ok) return;
    assert.equal(voicePrep.result.ok, false);
    if (voicePrep.result.ok) return;
    assert.equal(voicePrep.result.code, "short_voice.empty_narration");

    const imagePrep = await prepareSceneRender({
      atomId: seeded.atomId,
      sceneId,
      companyIdHint: seeded.companyId,
    });
    assert.equal(imagePrep.ok, false);
    if (imagePrep.ok) return;
    assert.equal(imagePrep.result.ok, false);
    if (imagePrep.result.ok) return;
    assert.equal(
      imagePrep.result.code,
      SHORT_RENDER_ERROR_CODES.EMPTY_VISUAL_PROMPT
    );
  });

  it("failed resetCleanSlate leaves original package intact when action is invalid", async () => {
    const seeded = await seedRichShort();
    const before = loadProductionBundle(seeded.atomId, seeded.revision);
    assert.ok(before);
    const beforeJson = JSON.stringify(before);

    const bad = await patchYouTubeShortDurableEdits({
      atomId: seeded.atomId,
      companyIdHint: seeded.companyId,
      resetCleanSlate: true,
      edits: { globalVisualStyle: "nope" },
    });
    assert.equal(bad.ok, false);
    if (bad.ok) return;
    assert.equal(bad.status, 400);

    const after = loadProductionBundle(seeded.atomId, seeded.revision);
    assert.ok(after);
    assert.equal(JSON.stringify(after), beforeJson);
  });
});
