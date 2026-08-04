import type { CompanyResearchImportV1 } from "@/brain/evaluation/company-research-assist";
import type { TopicCategoryId } from "@/brain/content/topic-category";

export type FetchResearchPromptResult =
  | { ok: true; prompt: string }
  | { ok: false; error: string; code?: string };

export async function fetchResearchPrompt(
  topicCategory: TopicCategoryId
): Promise<FetchResearchPromptResult> {
  const res = await fetch("/api/dev/brain/idea-lab/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      stage: "research_prompt",
      topicCategory,
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    prompt?: string;
    code?: string;
    error?: string;
  };
  if (!data.ok || !data.prompt) {
    return {
      ok: false,
      error: data.error ?? "Could not build research prompt",
      code: data.code,
    };
  }
  return { ok: true, prompt: data.prompt };
}

export type ValidateResearchImportResult =
  | {
      ok: true;
      researchImport: CompanyResearchImportV1;
      findingCount: number;
    }
  | { ok: false; error: string };

export async function validateResearchImportRequest(
  researchPaste: string
): Promise<ValidateResearchImportResult> {
  const res = await fetch("/api/dev/brain/idea-lab/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      stage: "research_validate",
      researchPaste,
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    researchImport?: CompanyResearchImportV1;
    findingCount?: number;
    error?: string;
  };
  if (!data.ok || !data.researchImport) {
    return {
      ok: false,
      error: data.error ?? "Invalid research import",
    };
  }
  return {
    ok: true,
    researchImport: data.researchImport,
    findingCount: data.findingCount ?? data.researchImport.findings.length,
  };
}
