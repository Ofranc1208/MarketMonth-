import type { SessionRefs, SessionSetters } from "./types";
import { postTopicGenerationAbandon } from "./atom-stage-api";

export function invalidateInFlight(refs: Pick<SessionRefs, "requestIdRef" | "abortRef">) {
  refs.requestIdRef.current += 1;
  refs.abortRef.current?.abort();
  refs.abortRef.current = null;
}

export function clearCandidateStage(
  setters: Pick<
    SessionSetters,
    | "setCandidates"
    | "setCandidateCompleteness"
    | "setCandidateWarnings"
    | "setCandidateDiagnostic"
    | "setSelectedCandidateId"
    | "setSelectedTopicContext"
  >,
  refs: Pick<SessionRefs, "selectedTopicContextRef">
) {
  setters.setCandidates(null);
  setters.setCandidateCompleteness(null);
  setters.setCandidateWarnings([]);
  setters.setCandidateDiagnostic(null);
  setters.setSelectedCandidateId(null);
  setters.setSelectedTopicContext(null);
  refs.selectedTopicContextRef.current = null;
}

export function startOver(
  refs: SessionRefs,
  setters: SessionSetters
) {
  const abandonId = refs.generationIdRef.current;
  invalidateInFlight(refs);
  refs.generationIdRef.current = null;
  setters.setGenerationId(null);
  setters.setSimilarTopicNotice(null);
  setters.setHistoryPersistNotice(null);
  setters.setSavedNotice(null);
  setters.setTopicDraft("");
  setters.setReadyResult(null);
  setters.setSelectedVariationId(null);
  setters.setError(null);
  setters.setSessionStatus("idle");
  setters.setLoadingCandidates(false);
  clearCandidateStage(setters, refs);
  setters.setAtom(null);
  setters.setAtomValidation(null);
  setters.setAtomRecordRevision(null);
  setters.setLoadingAtom(false);
  setters.setReviewingAtom(false);
  refs.atomRequestIdRef.current += 1;

  if (abandonId) {
    void postTopicGenerationAbandon(abandonId);
  }
}

export function clearAtomStage(
  setters: Pick<
    SessionSetters,
    "setAtom" | "setAtomValidation" | "setAtomRecordRevision"
  >
) {
  setters.setAtom(null);
  setters.setAtomValidation(null);
  setters.setAtomRecordRevision(null);
}
