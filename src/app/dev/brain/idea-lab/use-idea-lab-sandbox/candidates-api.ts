import type { TopicCategoryId } from "@/brain/content/topic-category";
import type { CompanyResearchImportV1 } from "@/brain/evaluation/company-research-assist";
import type { IdeaLabCandidatesResult } from "@/brain/evaluation/topic-candidate-types";

export type FetchCandidatesResult =
  | { ok: true; candidates: IdeaLabCandidatesResult }
  | { ok: false; error: string; code?: string };

export async function fetchCandidates(
  topicCategory: TopicCategoryId,
  researchImport?: CompanyResearchImportV1 | null
): Promise<FetchCandidatesResult> {
  const res = await fetch("/api/dev/brain/idea-lab/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      stage: "candidates",
      topicCategory,
      ...(researchImport ? { researchImport } : {}),
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    stage?: string;
    candidates?: IdeaLabCandidatesResult;
    code?: string;
    error?: string;
  };
  if (!data.ok || !data.candidates) {
    return {
      ok: false,
      error: data.error ?? "Candidate generate failed",
      code: data.code,
    };
  }
  return { ok: true, candidates: data.candidates };
}
