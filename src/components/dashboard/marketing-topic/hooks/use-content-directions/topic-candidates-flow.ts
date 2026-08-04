import type { TopicCategoryId } from "@/brain/content/topic-category";

import { invalidateInFlight } from "./session-control";
import { postTopicCandidates } from "./topic-candidates-api";
import type { SessionRefs, SessionSetters } from "./types";

type FetchTopicCandidatesArgs = {
  topicCategory: TopicCategoryId;
  canGenerate: boolean;
  domain: string | null;
  refs: SessionRefs;
  setters: SessionSetters;
  clearCandidateStage: () => void;
};

export async function fetchTopicCandidates({
  topicCategory,
  canGenerate,
  domain,
  refs,
  setters,
  clearCandidateStage,
}: FetchTopicCandidatesArgs): Promise<void> {
  const {
    setError,
    setSessionStatus,
    setSimilarTopicNotice,
    setHistoryPersistNotice,
    setSavedNotice,
    setReadyResult,
    setSelectedVariationId,
    setLoadingCandidates,
    setCandidates,
    setCandidateCompleteness,
    setCandidateWarnings,
    setCandidateDiagnostic,
  } = setters;
  const { requestIdRef, abortRef, lastFocusRef, lastModeRef } = refs;

  if (!canGenerate || !domain) {
    setError("Add a brand website to unlock generation.");
    setSessionStatus("error");
    return;
  }

  invalidateInFlight(refs);
  const requestId = requestIdRef.current;
  const controller = new AbortController();
  abortRef.current = controller;

  lastFocusRef.current = topicCategory;
  lastModeRef.current = "automatic";
  setError(null);
  setSimilarTopicNotice(null);
  setHistoryPersistNotice(null);
  setSavedNotice(null);
  setReadyResult(null);
  setSelectedVariationId(null);
  clearCandidateStage();
  setLoadingCandidates(true);
  setSessionStatus("idle");

  try {
    const { response: res, data } = await postTopicCandidates({
      domain,
      topicCategory,
      signal: controller.signal,
    });

    if (requestIdRef.current !== requestId) return;

    if (!res.ok || !data.ok || !data.result) {
      setError(data.error ?? "Could not rank topic candidates");
      setSessionStatus("error");
      return;
    }

    const result = data.result;
    if (result.status === "insufficient_context") {
      setCandidates(null);
      setCandidateCompleteness(null);
      setCandidateWarnings([]);
      setCandidateDiagnostic(result.diagnostic);
      return;
    }

    setCandidates(result.candidates);
    setCandidateCompleteness(result.completeness);
    setCandidateWarnings(result.warnings ?? []);
    setCandidateDiagnostic(null);
  } catch {
    if (controller.signal.aborted) return;
    if (requestIdRef.current !== requestId) return;
    setError("Network error while ranking topic candidates");
    setSessionStatus("error");
  } finally {
    if (abortRef.current === controller) {
      abortRef.current = null;
    }
    if (requestIdRef.current === requestId) {
      setLoadingCandidates(false);
    }
  }
}
