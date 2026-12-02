import { randomBytes } from "node:crypto";

import {
  computeMessageHash,
  contentAtomSchema,
  isAtomSpecialistReady,
  type ContentAtom,
} from "@/brain/atom";
import { patchYouTubeShortDurableEdits } from "@/brain/channels/youtube-short/youtube-short-service";
import { shortHash } from "@/brain/content/evidence";
import { createAtomRepository } from "@/brain/store";

import { produceContentBundle } from "./produce-content-bundle";

export type OpenScratchStudioInput = {
  sourceAtomId: string;
  companyIdHint: string;
};

export type OpenScratchStudioResult =
  | {
      ok: true;
      atomId: string;
      sourceAtomId: string;
      studioPath: string;
    }
  | { ok: false; error: string; status: number };

const DIRECTION_ID_MAX = 64;
const MINT_ATTEMPTS = 3;

/**
 * Development testing shortcut: clone a locked atom into a new atomId,
 * produce a Short bundle, then Reset Studio on the clone only.
 *
 * Does not skip atom lock. Does not mutate the source atom or its bundle.
 * Canonical product path remains Marketing Topic → approve/lock → Studio
 * (ADR 0005). This exists so operators can skip the Topic UI while testing.
 */
export function isScratchStudioEnabled(): boolean {
  return process.env.NODE_ENV !== "production";
}

export function studioPathForAtom(atomId: string): string {
  return `/content?atomId=${encodeURIComponent(atomId.trim())}`;
}

function mintDirectionId(nowMs: number, nonce: string): string {
  return `scratch_${nowMs.toString(36)}_${nonce}`.slice(0, DIRECTION_ID_MAX);
}

export function mintScratchAtomFromLocked(
  source: ContentAtom,
  options?: { nowMs?: number; nonce?: string }
): { ok: true; atom: ContentAtom; buildKey: string } | { ok: false; error: string } {
  if (source.approvalStatus !== "locked") {
    return {
      ok: false,
      error: `Source atom must be locked (approvalStatus=${source.approvalStatus})`,
    };
  }
  if (!isAtomSpecialistReady(source)) {
    return {
      ok: false,
      error: `Source atom is not specialist-ready (buildStatus=${source.buildStatus})`,
    };
  }

  const nonce = options?.nonce?.trim() || randomBytes(4).toString("hex");
  const nowMs = options?.nowMs ?? Date.now();
  const selectedDirectionId = mintDirectionId(nowMs, nonce);
  const companyId = source.lineage.companyId;
  const atom_id = `atom_${shortHash(
    `${companyId}|${source.lineage.brandCoreHash}|${selectedDirectionId}`
  )}`;

  if (atom_id === source.atom_id) {
    return { ok: false, error: "Scratch atom collided with the source atomId" };
  }

  const draft: ContentAtom = {
    ...source,
    atom_id,
    atom_version: 1,
    approvalStatus: "locked",
    lineage: {
      ...source.lineage,
      selectedDirectionId,
      createdAt: new Date(nowMs).toISOString(),
    },
  };
  const atom = contentAtomSchema.parse({
    ...draft,
    message_hash: computeMessageHash(draft),
  });

  return {
    ok: true,
    atom,
    buildKey: `scratch|${atom.atom_id}|${selectedDirectionId}`,
  };
}

export async function openScratchStudio(
  input: OpenScratchStudioInput
): Promise<OpenScratchStudioResult> {
  if (!isScratchStudioEnabled()) {
    return {
      ok: false,
      error: "Blank Studio shortcut is development-only. Use Marketing Topic to lock a new atom.",
      status: 403,
    };
  }

  const sourceAtomId = input.sourceAtomId.trim();
  const companyIdHint = input.companyIdHint.trim();
  if (!sourceAtomId) {
    return { ok: false, error: "atomId is required", status: 400 };
  }
  if (!companyIdHint) {
    return { ok: false, error: "companyId is required", status: 400 };
  }

  const repo = createAtomRepository();
  const stored = await repo.findLatestByAtomId(sourceAtomId);
  if (!stored) {
    return { ok: false, error: "Atom not found", status: 404 };
  }
  if (
    stored.company_id.trim().toLowerCase() !== companyIdHint.toLowerCase()
  ) {
    return { ok: false, error: "Atom not found", status: 404 };
  }

  const sourceSnapshot = structuredClone(stored.atom);
  const sourceRevision = stored.record_revision;

  let minted: ReturnType<typeof mintScratchAtomFromLocked> | null = null;
  for (let attempt = 0; attempt < MINT_ATTEMPTS; attempt++) {
    minted = mintScratchAtomFromLocked(stored.atom);
    if (minted.ok) break;
  }
  if (!minted || !minted.ok) {
    return {
      ok: false,
      error: minted?.error ?? "Could not mint a scratch atom",
      status: 422,
    };
  }

  await repo.save(minted.atom, {
    validationReport: stored.validation_report ?? null,
    buildKey: minted.buildKey,
  });

  const produced = await produceContentBundle({
    atomId: minted.atom.atom_id,
    companyIdHint,
    formatIds: ["youtube_short"],
  });
  if (!produced.ok) {
    return {
      ok: false,
      error: produced.error,
      status: produced.status,
    };
  }

  const wiped = await patchYouTubeShortDurableEdits({
    atomId: minted.atom.atom_id,
    companyIdHint,
    resetCleanSlate: true,
  });
  if (!wiped.ok) {
    return { ok: false, error: wiped.error, status: wiped.status };
  }

  const sourceAfter = await repo.findLatestByAtomId(sourceAtomId);
  if (
    !sourceAfter ||
    sourceAfter.atom.atom_id !== sourceSnapshot.atom_id ||
    sourceAfter.record_revision !== sourceRevision ||
    sourceAfter.atom.atom_version !== sourceSnapshot.atom_version
  ) {
    return {
      ok: false,
      error: "Source atom changed unexpectedly; aborting navigation",
      status: 500,
    };
  }

  return {
    ok: true,
    atomId: minted.atom.atom_id,
    sourceAtomId,
    studioPath: studioPathForAtom(minted.atom.atom_id),
  };
}
