import type { TopicCategoryId } from "@/brain/content/topic-category";
import type { TopicCandidateGenerationResult } from "@/brain/evaluation/topic-candidate-types";

export type TopicCandidatesApiResponse = {
  ok?: boolean;
  error?: string;
  result?: TopicCandidateGenerationResult;
};

export async function postTopicCandidates(input: {
  domain: string;
  topicCategory: TopicCategoryId;
  signal: AbortSignal;
}): Promise<{ response: Response; data: TopicCandidatesApiResponse }> {
  const response = await fetch("/api/brain/topic-candidates", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      domain: input.domain,
      topicCategory: input.topicCategory,
    }),
    signal: input.signal,
  });
  const data = (await response.json()) as TopicCandidatesApiResponse;
  return { response, data };
}
