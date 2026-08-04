import type {
  AtomValidationReport,
  ContentAtom,
  LimitationsAcknowledgement,
} from "@/brain/atom";
import type { ContentDirectionsHandoffV1 } from "@/brain/content/types";
import { REQUIRED_VARIATION_COUNT } from "@/brain/content/types";
import type { TopicCategoryId } from "@/brain/content/topic-category";
import type { IdeaLabRun } from "@/brain/evaluation/idea-lab.types";

import { LAB_COMPANY_ID } from "./types";

export function buildLabHandoff(
  run: IdeaLabRun,
  variations: { id: string }[],
  topicCategory: TopicCategoryId | null,
  ideaId: string
): ContentDirectionsHandoffV1 | null {
  if (variations.length !== REQUIRED_VARIATION_COUNT) return null;
  if (!variations.some((v) => v.id === ideaId)) return null;
  const domain =
    run.contextSummary.website
      ?.replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0] || LAB_COMPANY_ID;
  return {
    version: 1,
    generationId: run.runId,
    contextVersion: run.brandCoreSummary.brandCoreHash,
    brand: {
      name: run.contextSummary.brandName,
      domain,
    },
    mode: "manual",
    masterTopic: {
      id: run.directionLineage?.selectedTopicId ?? `lab_${run.runId}`,
      source: "manual",
      punchline: run.generation.masterTopic,
      subheading: "",
      rationale: run.generation.masterTopicRationale ?? "",
      evidenceIds: [],
      confidence: "medium",
      safety: { status: "safe", reasons: [] },
    },
    variations: variations as ContentDirectionsHandoffV1["variations"],
    selectedVariationId: ideaId,
    selectedAt: new Date().toISOString(),
    ...(topicCategory ? { topicCategory } : {}),
  };
}

export type BuildContentAtomResult =
  | {
      ok: true;
      atom: ContentAtom;
      validation: AtomValidationReport | null;
      recordRevision: number;
    }
  | { ok: false; error: string };

export async function buildContentAtomFromHandoff(
  handoff: ContentDirectionsHandoffV1,
  ideaId: string
): Promise<BuildContentAtomResult> {
  const res = await fetch("/api/brain/content-atom", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      handoff,
      domain: handoff.brand.domain,
      selectedVariationId: ideaId,
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    atom?: ContentAtom;
    validation?: AtomValidationReport;
    recordRevision?: number;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.atom) {
    return { ok: false, error: data.error ?? "Content Atom build failed" };
  }
  return {
    ok: true,
    atom: data.atom,
    validation: data.validation ?? null,
    recordRevision: data.recordRevision ?? 1,
  };
}

export type ReviewContentAtomResult =
  | { ok: true; atom: ContentAtom; recordRevision: number }
  | { ok: false; error: string };

export async function reviewContentAtom(
  atom: ContentAtom,
  action: "approve" | "request_changes" | "reject",
  recordRevision: number | null,
  limitationsAcknowledgement?: LimitationsAcknowledgement
): Promise<ReviewContentAtomResult> {
  const res = await fetch("/api/brain/content-atom/review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      atomId: atom.atom_id,
      domain: atom.lineage.companyId || LAB_COMPANY_ID,
      action,
      expectedRevision: recordRevision ?? undefined,
      limitationsAcknowledgement,
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    atom?: ContentAtom;
    recordRevision?: number;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.atom) {
    return { ok: false, error: data.error ?? "Atom review failed" };
  }
  return {
    ok: true,
    atom: data.atom,
    recordRevision: data.recordRevision ?? recordRevision ?? 1,
  };
}

export function createAtomTraceStep(
  prev: IdeaLabRun,
  nextAtom: ContentAtom,
  status: "success" | "error"
) {
  return {
    step: (prev.trace?.length ?? 0) + 1,
    stage: "atom",
    modulePath: "src/brain/use-cases/build-content-atom-from-handoff.ts",
    symbol: "buildContentAtomFromHandoff",
    status,
    completedAt: new Date().toISOString(),
    outputSummary: {
      atomId: nextAtom.atom_id,
      buildStatus: nextAtom.buildStatus,
      approvalStatus: nextAtom.approvalStatus,
    },
  };
}
