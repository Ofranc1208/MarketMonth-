import type {
  AtomValidationReport,
  ContentAtom,
  LimitationsAcknowledgement,
} from "@/brain/atom";
import type { SelectedTopicContext } from "@/brain/content/direction-writing-context";
import type { TopicCategoryId } from "@/brain/content/topic-category";
import { buildContentDirectionsHandoff } from "@/brain/content/handoff";

import type { ReadyDirectionResult } from "../../types";

export async function postTopicGenerationAbandon(
  generationId: string
): Promise<void> {
  await fetch("/api/brain/topic-generation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "abandon",
      generationId,
    }),
  }).catch(() => {
    /* history abandon is best-effort */
  });
}

export async function postTopicGenerationContinue(input: {
  generationId: string;
  selectedDirectionId: string;
  selectedTopicContext?: SelectedTopicContext;
  handoff: unknown;
}): Promise<void> {
  await fetch("/api/brain/topic-generation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "continue",
      generationId: input.generationId,
      selectedDirectionId: input.selectedDirectionId,
      selectedTopicContext: input.selectedTopicContext,
      handoff: input.handoff,
    }),
  }).catch(() => {
    /* history update is best-effort */
  });
}

export type BuildAtomApiResult =
  | {
      ok: true;
      atom: ContentAtom;
      validation: AtomValidationReport | null;
      recordRevision: number;
    }
  | { ok: false; error: string };

export async function postContentAtom(input: {
  handoff: unknown;
  domain: string;
  selectedVariationId: string;
}): Promise<BuildAtomApiResult> {
  const res = await fetch("/api/brain/content-atom", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      handoff: input.handoff,
      domain: input.domain,
      selectedVariationId: input.selectedVariationId,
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

export type ReviewAtomApiResult =
  | {
      ok: true;
      atom: ContentAtom;
      recordRevision: number;
    }
  | { ok: false; error: string };

export async function postContentAtomReview(input: {
  atomId: string;
  domain: string;
  action: "approve" | "request_changes" | "reject";
  expectedRevision?: number;
  limitationsAcknowledgement?: LimitationsAcknowledgement;
}): Promise<ReviewAtomApiResult> {
  const res = await fetch("/api/brain/content-atom/review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      atomId: input.atomId,
      domain: input.domain,
      action: input.action,
      expectedRevision: input.expectedRevision,
      limitationsAcknowledgement: input.limitationsAcknowledgement,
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
    recordRevision: data.recordRevision ?? input.expectedRevision ?? 1,
  };
}

export function buildDirectionHandoff(input: {
  result: ReadyDirectionResult;
  selectedVariationId: string;
  brandDomain: string;
  topicCategory?: TopicCategoryId;
  extraContextSummary?: string;
}) {
  return buildContentDirectionsHandoff({
    result: input.result,
    selectedVariationId: input.selectedVariationId,
    brandDomain: input.brandDomain,
    topicCategory: input.topicCategory,
    extraContextSummary: input.extraContextSummary,
  });
}
