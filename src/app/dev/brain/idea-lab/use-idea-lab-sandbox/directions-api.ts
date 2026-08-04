import type { TopicCategoryId } from "@/brain/content/topic-category";
import type { IdeaLabRun } from "@/brain/evaluation/idea-lab.types";

export type SelectedTopicContext = {
  topicId: string;
  masterTitle: string;
  objective: TopicCategoryId;
  audience?: string;
  audiencePain?: string;
  strategicAngle?: string;
  relevanceReasons?: string[];
  evidenceIds?: string[];
  subjectLabel?: string;
};

export type FetchDirectionsResult =
  | { ok: true; run: IdeaLabRun }
  | { ok: false; error: string; code?: string };

export async function fetchDirections(
  topicCategory: TopicCategoryId,
  selectedTopicContext: SelectedTopicContext
): Promise<FetchDirectionsResult> {
  const res = await fetch("/api/dev/brain/idea-lab/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      stage: "directions",
      topicCategory,
      selectedTopicContext,
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    run?: IdeaLabRun;
    code?: string;
    error?: string;
  };
  if (!data.ok || !data.run) {
    return {
      ok: false,
      error: data.error ?? "Generate failed",
      code: data.code,
    };
  }
  return { ok: true, run: data.run };
}
