import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
  approveAtom,
  computeMessageHash,
  contentAtomSchema,
  deriveLimitations,
  lockAtom,
  type ContentAtom,
} from "@/brain/atom";
import { YOUTUBE_SHORT_SCENE_COUNT_MIN } from "@/brain/channels/youtube-short/youtube-short-draft";
import { loadLatestProductionBundle } from "@/brain/content-studio/bundle-store";
import { parseFixtureCsv } from "@/brain/content/repository/parse-fixture-csv";
import { runCoreContentBrain } from "@/brain/pipeline";
import { createAtomRepository } from "@/brain/store";

import {
  mintScratchAtomFromLocked,
  openScratchStudio,
  studioPathForAtom,
} from "./open-scratch-studio";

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

async function lockedAtomFromFixture(): Promise<ContentAtom> {
  const text = readFileSync(
    path.join(process.cwd(), "data/companies/zynava.com/approved.csv"),
    "utf8"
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
                : ["limited atom acknowledged for scratch-studio test"],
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

function uniqueLockedSource(base: ContentAtom, nonce: string): ContentAtom {
  const selectedDirectionId = `src_${nonce}`.slice(0, 64);
  const draft: ContentAtom = {
    ...base,
    atom_id: `atom_src_${nonce}`.slice(0, 64),
    atom_version: 1,
    lineage: {
      ...base.lineage,
      selectedDirectionId,
    },
  };
  return contentAtomSchema.parse({
    ...draft,
    message_hash: computeMessageHash(draft),
  });
}

describe("mintScratchAtomFromLocked", () => {
  it("mints a different locked atomId without changing the source object", async () => {
    const source = await lockedAtomFromFixture();
    const snapshot = structuredClone(source);
    const first = mintScratchAtomFromLocked(source, {
      nowMs: 1_700_000_000_000,
      nonce: "aaaa1111",
    });
    const second = mintScratchAtomFromLocked(source, {
      nowMs: 1_700_000_000_001,
      nonce: "bbbb2222",
    });
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    if (!first.ok || !second.ok) throw new Error("mint failed");
    assert.notEqual(first.atom.atom_id, source.atom_id);
    assert.notEqual(second.atom.atom_id, first.atom.atom_id);
    assert.equal(first.atom.approvalStatus, "locked");
    assert.equal(first.atom.lineage.companyId, source.lineage.companyId);
    assert.deepEqual(source, snapshot);
    assert.equal(
      first.atom.message_hash,
      computeMessageHash(first.atom)
    );
  });

  it("rejects an unlocked source", async () => {
    const locked = await lockedAtomFromFixture();
    const unlocked = { ...locked, approvalStatus: "approved" as const };
    const result = mintScratchAtomFromLocked(unlocked);
    assert.equal(result.ok, false);
  });
});

describe("openScratchStudio", () => {
  it("creates a blank Short on a new atom and leaves the source untouched", async () => {
    const base = await lockedAtomFromFixture();
    const source = uniqueLockedSource(
      base,
      `scratchsrc_${Date.now().toString(36)}`
    );
    const repo = createAtomRepository();
    const stored = await repo.save(source, {
      validationReport: null,
      buildKey: `test|${source.atom_id}|scratch-src`,
    });

    const outcome = await openScratchStudio({
      sourceAtomId: source.atom_id,
      companyIdHint: stored.company_id,
    });
    if (!outcome.ok) {
      throw new Error(outcome.error);
    }

    assert.notEqual(outcome.atomId, source.atom_id);
    assert.equal(outcome.sourceAtomId, source.atom_id);
    assert.equal(outcome.studioPath, studioPathForAtom(outcome.atomId));

    const sourceAfter = await repo.findLatestByAtomId(source.atom_id);
    assert.ok(sourceAfter);
    assert.equal(sourceAfter.record_revision, stored.record_revision);
    assert.equal(sourceAfter.atom.atom_version, source.atom_version);
    assert.equal(sourceAfter.atom.atom_id, source.atom_id);

    const bundle = loadLatestProductionBundle(outcome.atomId);
    assert.ok(bundle);
    const short = bundle.packages.find((p) => p.formatId === "youtube_short");
    assert.ok(short);
    assert.equal(short.formatId, "youtube_short");
    if (short.formatId !== "youtube_short") throw new Error("expected short");
    assert.equal(short.scenes.length, YOUTUBE_SHORT_SCENE_COUNT_MIN);
    assert.ok(short.scenes.every((scene) => scene.visualPrompt === ""));
  });
});
