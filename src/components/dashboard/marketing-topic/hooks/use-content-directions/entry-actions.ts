import type { TopicCategoryId } from "@/brain/content/topic-category";
import type { TopicCandidate } from "@/brain/evaluation/topic-candidate-types";
import {
  selectedTopicContextFromCandidate,
  selectedTopicContextFromTypedTopic,
} from "@/components/topic-candidates/from-candidate";

import type { ExtraContextUiState } from "../../extra-context-client";
import type { RequestDirectionsArgs, SessionSetters } from "./types";

type PlainEntryDeps = {
  setters: SessionSetters;
  topicDraft: string;
  clearCandidateStage: () => void;
  requestDirections: (args: RequestDirectionsArgs) => Promise<void>;
};

/** Pure helpers — call only from event handlers / async paths, not as render-time factories. */
export function selectVariationAction(
  setters: SessionSetters,
  id: string
): void {
  setters.setSelectedVariationId(id);
  setters.setSavedNotice(null);
}

export async function createFromTopicAction(
  deps: PlainEntryDeps,
  ctx: ExtraContextUiState,
  focus: TopicCategoryId | null
): Promise<void> {
  const { setters, topicDraft, clearCandidateStage, requestDirections } = deps;
  if (!focus) {
    setters.setError("Please select what you want this topic to accomplish.");
    setters.setSessionStatus("error");
    return;
  }
  const title = topicDraft.trim();
  if (!title) {
    setters.setError("Enter a topic to create directions.");
    setters.setSessionStatus("error");
    return;
  }
  clearCandidateStage();
  const typed = selectedTopicContextFromTypedTopic(title, focus);
  await requestDirections({
    mode: "manual",
    contextState: ctx,
    topicCategory: focus,
    generationReason: "manual",
    clearCards: true,
    selectedTopicContext: typed,
  });
}

export async function selectCandidateAction(
  deps: PlainEntryDeps,
  candidate: TopicCandidate,
  ctx: ExtraContextUiState,
  focus: TopicCategoryId | null
): Promise<void> {
  const { setters, requestDirections } = deps;
  if (!focus) {
    setters.setError("Please select what you want this topic to accomplish.");
    setters.setSessionStatus("error");
    return;
  }
  setters.setSelectedCandidateId(candidate.topicId);
  setters.setTopicDraft(candidate.title);
  const stc = selectedTopicContextFromCandidate(candidate, focus);
  await requestDirections({
    mode: "automatic",
    contextState: ctx,
    topicCategory: focus,
    generationReason: "automatic",
    clearCards: true,
    selectedTopicContext: stc,
  });
}
