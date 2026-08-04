import type { MutableRefObject } from "react";

import type {
  AtomValidationReport,
  ContentAtom,
  LimitationsAcknowledgement,
} from "@/brain/atom";
import type { SelectedTopicContext } from "@/brain/content/direction-writing-context";
import type { TopicCategoryId } from "@/brain/content/topic-category";
import type {
  TopicCandidate,
  TopicGenerationDiagnostic,
  TopicGenerationWarning,
} from "@/brain/evaluation/topic-candidate-types";

import type { ExtraContextUiState } from "../../extra-context-client";
import type { ReadyDirectionResult } from "../../types";

export type SessionStatus = "idle" | "generating" | "ready" | "error";

export type UseContentDirectionsArgs = {
  brandName: string;
  domain: string | null;
  canGenerate: boolean;
};

export type SessionRefs = {
  requestIdRef: MutableRefObject<number>;
  abortRef: MutableRefObject<AbortController | null>;
  generationIdRef: MutableRefObject<string | null>;
  atomRequestIdRef: MutableRefObject<number>;
  selectedTopicContextRef: MutableRefObject<SelectedTopicContext | null>;
  lastFocusRef: MutableRefObject<TopicCategoryId | null>;
  lastExtraSummaryRef: MutableRefObject<string | undefined>;
  lastContextRef: MutableRefObject<ExtraContextUiState | null>;
  lastModeRef: MutableRefObject<"automatic" | "manual">;
};

export type SessionState = {
  sessionStatus: SessionStatus;
  readyResult: ReadyDirectionResult | null;
  selectedVariationId: string | null;
  generationId: string | null;
  topicDraft: string;
  error: string | null;
  similarTopicNotice: string | null;
  historyPersistNotice: string | null;
  savedNotice: string | null;
  candidates: TopicCandidate[] | null;
  candidateCompleteness: "complete" | "limited" | null;
  candidateWarnings: TopicGenerationWarning[];
  candidateDiagnostic: TopicGenerationDiagnostic | null;
  selectedCandidateId: string | null;
  selectedTopicContext: SelectedTopicContext | null;
  loadingCandidates: boolean;
  atom: ContentAtom | null;
  atomValidation: AtomValidationReport | null;
  atomRecordRevision: number | null;
  loadingAtom: boolean;
  reviewingAtom: boolean;
};

import type { Dispatch, SetStateAction } from "react";

export type SessionSetters = {
  setSessionStatus: Dispatch<SetStateAction<SessionStatus>>;
  setReadyResult: Dispatch<SetStateAction<ReadyDirectionResult | null>>;
  setSelectedVariationId: Dispatch<SetStateAction<string | null>>;
  setGenerationId: Dispatch<SetStateAction<string | null>>;
  setTopicDraft: Dispatch<SetStateAction<string>>;
  setError: Dispatch<SetStateAction<string | null>>;
  setSimilarTopicNotice: Dispatch<SetStateAction<string | null>>;
  setHistoryPersistNotice: Dispatch<SetStateAction<string | null>>;
  setSavedNotice: Dispatch<SetStateAction<string | null>>;
  setCandidates: Dispatch<SetStateAction<TopicCandidate[] | null>>;
  setCandidateCompleteness: Dispatch<
    SetStateAction<"complete" | "limited" | null>
  >;
  setCandidateWarnings: Dispatch<SetStateAction<TopicGenerationWarning[]>>;
  setCandidateDiagnostic: Dispatch<
    SetStateAction<TopicGenerationDiagnostic | null>
  >;
  setSelectedCandidateId: Dispatch<SetStateAction<string | null>>;
  setSelectedTopicContext: Dispatch<
    SetStateAction<SelectedTopicContext | null>
  >;
  setLoadingCandidates: Dispatch<SetStateAction<boolean>>;
  setAtom: Dispatch<SetStateAction<ContentAtom | null>>;
  setAtomValidation: Dispatch<SetStateAction<AtomValidationReport | null>>;
  setAtomRecordRevision: Dispatch<SetStateAction<number | null>>;
  setLoadingAtom: Dispatch<SetStateAction<boolean>>;
  setReviewingAtom: Dispatch<SetStateAction<boolean>>;
};

export type RequestDirectionsArgs = {
  mode: "automatic" | "manual";
  contextState: ExtraContextUiState;
  topicCategory: TopicCategoryId | null;
  generationReason?: "manual" | "automatic" | "regenerate";
  lockedMasterTopic?: string;
  parentGenerationId?: string | null;
  clearCards?: boolean;
  selectedTopicContext?: SelectedTopicContext;
};

export type { LimitationsAcknowledgement };
