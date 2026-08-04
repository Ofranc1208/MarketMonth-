"use client";

import { startTransition, useRef, useState } from "react";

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

import type { ReadyDirectionResult } from "../../types";
import {
  buildDirectionHandoff,
  postContentAtom,
  postContentAtomReview,
  postTopicGenerationContinue,
} from "./atom-stage-api";
import {
  buildDirectionsRequestBody,
  extraContextSummaryFromBody,
  postContentDirections,
} from "./content-directions-api";
import {
  createFromTopicAction,
  selectCandidateAction,
  selectVariationAction,
} from "./entry-actions";
import {
  clearAtomStage,
  clearCandidateStage as resetCandidateStage,
  invalidateInFlight,
  startOver as resetSession,
} from "./session-control";
import { fetchTopicCandidates as runTopicCandidatesFlow } from "./topic-candidates-flow";
import type { RequestDirectionsArgs, SessionStatus } from "./types";

type UseContentDirectionsArgs = {
  brandName: string;
  domain: string | null;
  canGenerate: boolean;
};

/**
 * Marketing Topic workspace = ephemeral session only.
 * Flow: candidates → directions → build atom → approve/lock → /content?atomId=
 * Does not write Studio localStorage handoff pointers.
 */
export function useContentDirections({
  brandName,
  domain,
  canGenerate,
}: UseContentDirectionsArgs) {
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>("idle");
  const [readyResult, setReadyResult] = useState<ReadyDirectionResult | null>(
    null
  );
  const [selectedVariationId, setSelectedVariationId] = useState<string | null>(
    null
  );
  const [generationId, setGenerationId] = useState<string | null>(null);
  const [topicDraft, setTopicDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [similarTopicNotice, setSimilarTopicNotice] = useState<string | null>(
    null
  );
  const [historyPersistNotice, setHistoryPersistNotice] = useState<
    string | null
  >(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [candidates, setCandidates] = useState<TopicCandidate[] | null>(null);
  const [candidateCompleteness, setCandidateCompleteness] = useState<
    "complete" | "limited" | null
  >(null);
  const [candidateWarnings, setCandidateWarnings] = useState<
    TopicGenerationWarning[]
  >([]);
  const [candidateDiagnostic, setCandidateDiagnostic] =
    useState<TopicGenerationDiagnostic | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    null
  );
  const [selectedTopicContext, setSelectedTopicContext] =
    useState<SelectedTopicContext | null>(null);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [atom, setAtom] = useState<ContentAtom | null>(null);
  const [atomValidation, setAtomValidation] =
    useState<AtomValidationReport | null>(null);
  const [atomRecordRevision, setAtomRecordRevision] = useState<number | null>(
    null
  );
  const [loadingAtom, setLoadingAtom] = useState(false);
  const [reviewingAtom, setReviewingAtom] = useState(false);

  const lastFocusRef = useRef<TopicCategoryId | null>(null);
  const lastExtraSummaryRef = useRef<string | undefined>(undefined);
  const lastContextRef = useRef<
    import("../../extra-context-client").ExtraContextUiState | null
  >(null);
  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const lastModeRef = useRef<"automatic" | "manual">("automatic");
  const generationIdRef = useRef<string | null>(null);
  const selectedTopicContextRef = useRef<SelectedTopicContext | null>(null);
  const atomRequestIdRef = useRef(0);

  const refs = {
    requestIdRef,
    abortRef,
    generationIdRef,
    atomRequestIdRef,
    selectedTopicContextRef,
    lastFocusRef,
    lastExtraSummaryRef,
    lastContextRef,
    lastModeRef,
  };

  const setters = {
    setSessionStatus,
    setReadyResult,
    setSelectedVariationId,
    setGenerationId,
    setTopicDraft,
    setError,
    setSimilarTopicNotice,
    setHistoryPersistNotice,
    setSavedNotice,
    setCandidates,
    setCandidateCompleteness,
    setCandidateWarnings,
    setCandidateDiagnostic,
    setSelectedCandidateId,
    setSelectedTopicContext,
    setLoadingCandidates,
    setAtom,
    setAtomValidation,
    setAtomRecordRevision,
    setLoadingAtom,
    setReviewingAtom,
  };

  function clearCandidateStage() {
    resetCandidateStage(setters, refs);
  }

  function startOver() {
    resetSession(refs, setters);
  }

  async function fetchTopicCandidates(
    topicCategory: TopicCategoryId
  ): Promise<void> {
    return runTopicCandidatesFlow({
      topicCategory,
      canGenerate,
      domain,
      refs,
      setters,
      clearCandidateStage,
    });
  }

  async function requestDirections(args: RequestDirectionsArgs): Promise<void> {
    if (!canGenerate || !domain) {
      setError("Add a brand website to unlock generation.");
      setSessionStatus("error");
      return;
    }

    const built = buildDirectionsRequestBody({
      domain,
      args,
      topicDraft,
    });
    if (!built.ok) {
      setError(built.error);
      setSessionStatus("error");
      return;
    }

    lastFocusRef.current = args.topicCategory;
    lastExtraSummaryRef.current = extraContextSummaryFromBody(built.body);
    lastContextRef.current = args.contextState;
    lastModeRef.current = args.mode;
    if (args.selectedTopicContext) {
      selectedTopicContextRef.current = args.selectedTopicContext;
      setSelectedTopicContext(args.selectedTopicContext);
    }

    invalidateInFlight(refs);
    const requestId = requestIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    setSimilarTopicNotice(null);
    setHistoryPersistNotice(null);
    setSavedNotice(null);
    setError(null);
    if (args.clearCards) {
      setReadyResult(null);
      setSelectedVariationId(null);
    }
    setSessionStatus("generating");

    try {
      const { response: res, data } = await postContentDirections({
        body: built.body,
        signal: controller.signal,
      });

      if (requestIdRef.current !== requestId) {
        return;
      }

      if (!res.ok || !data.ok || !data.result) {
        setError(data.error ?? "Could not create content directions");
        setSessionStatus("error");
        return;
      }

      const next = data.result;
      if (next.status === "blocked") {
        setReadyResult(null);
        setSelectedVariationId(null);
        setError(
          next.warnings[0] ??
            `Blocked: ${(next.missingFields ?? []).join(", ") || "unavailable"}`
        );
        setSessionStatus("error");
        return;
      }

      const nextGenerationId = data.meta?.generationId ?? null;
      generationIdRef.current = nextGenerationId;
      setGenerationId(nextGenerationId);
      if (data.meta?.similarTopicNotice) {
        setSimilarTopicNotice(data.meta.similarTopicNotice);
      }
      if (data.meta?.historyPersisted === false) {
        setHistoryPersistNotice(
          data.meta.historyError
            ? `Ideas were created, but topic history was not saved (${data.meta.historyError}). This run cannot be compared later.`
            : "Ideas were created, but topic history was not saved. This run cannot be compared later."
        );
      }

      startTransition(() => {
        if (requestIdRef.current !== requestId) return;
        setTopicDraft(next.masterTopic.punchline);
        setReadyResult(next);
        setSelectedVariationId(null);
        setSessionStatus("ready");
      });
    } catch {
      if (controller.signal.aborted) return;
      if (requestIdRef.current !== requestId) return;
      setError("Network error while creating content directions");
      setSessionStatus("error");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }

  async function confirmDirectionAndBuildAtom(
    variationId?: string,
    opts?: {
      topicCategory?: TopicCategoryId | null;
      extraContextSummary?: string;
    }
  ): Promise<boolean> {
    const id = variationId ?? selectedVariationId;
    if (!domain || !readyResult || !id) return false;

    const focus = opts?.topicCategory ?? lastFocusRef.current ?? null;
    const extraSummary =
      opts?.extraContextSummary ?? lastExtraSummaryRef.current;

    const built = buildDirectionHandoff({
      result: readyResult,
      selectedVariationId: id,
      brandDomain: domain,
      topicCategory: focus ?? undefined,
      extraContextSummary: extraSummary,
    });
    if (!built.ok) {
      setError(built.errors.join("; "));
      setSessionStatus("error");
      return false;
    }

    setSelectedVariationId(id);
    setSavedNotice(null);

    const gid = generationIdRef.current ?? generationId;
    if (gid) {
      void postTopicGenerationContinue({
        generationId: gid,
        selectedDirectionId: id,
        selectedTopicContext:
          selectedTopicContextRef.current ?? selectedTopicContext ?? undefined,
        handoff: built.handoff,
      });
    }

    atomRequestIdRef.current += 1;
    const requestId = atomRequestIdRef.current;
    setLoadingAtom(true);
    setError(null);
    setAtom(null);
    setAtomValidation(null);
    try {
      const data = await postContentAtom({
        handoff: built.handoff,
        domain,
        selectedVariationId: id,
      });
      if (atomRequestIdRef.current !== requestId) return false;
      if (!data.ok) {
        setError(data.error);
        return false;
      }
      setAtom(data.atom);
      setAtomValidation(data.validation);
      setAtomRecordRevision(data.recordRevision);
      return true;
    } catch {
      if (atomRequestIdRef.current !== requestId) return false;
      setError("Network error while building Content Atom");
      return false;
    } finally {
      if (atomRequestIdRef.current === requestId) {
        setLoadingAtom(false);
      }
    }
  }

  async function reviewMtAtom(
    action: "approve" | "request_changes" | "reject",
    limitationsAcknowledgement?: LimitationsAcknowledgement
  ): Promise<ContentAtom | null> {
    if (!atom || !domain) return null;
    setReviewingAtom(true);
    setError(null);
    try {
      const data = await postContentAtomReview({
        atomId: atom.atom_id,
        domain: atom.lineage.companyId || domain,
        action,
        expectedRevision: atomRecordRevision ?? undefined,
        limitationsAcknowledgement,
      });
      if (!data.ok) {
        setError(data.error);
        return null;
      }
      setAtom(data.atom);
      setAtomRecordRevision(data.recordRevision);
      return data.atom;
    } catch {
      setError("Network error while reviewing Content Atom");
      return null;
    } finally {
      setReviewingAtom(false);
    }
  }

  function selectVariation(id: string) {
    selectVariationAction(setters, id);
  }

  async function createFromTopic(
    ctx: import("../../extra-context-client").ExtraContextUiState,
    focus: TopicCategoryId | null
  ) {
    await createFromTopicAction(
      { setters, topicDraft, clearCandidateStage, requestDirections },
      ctx,
      focus
    );
  }

  async function selectCandidate(
    candidate: TopicCandidate,
    ctx: import("../../extra-context-client").ExtraContextUiState,
    focus: TopicCategoryId | null
  ) {
    await selectCandidateAction(
      { setters, topicDraft, clearCandidateStage, requestDirections },
      candidate,
      ctx,
      focus
    );
  }

  async function autoGenerate(
    ctx: import("../../extra-context-client").ExtraContextUiState,
    focus: TopicCategoryId | null
  ) {
    if (!focus) {
      setError("Please select what you want this topic to accomplish.");
      setSessionStatus("error");
      return;
    }
    lastContextRef.current = ctx;
    return fetchTopicCandidates(focus);
  }

  function regenerateIdeas(
    ctx: import("../../extra-context-client").ExtraContextUiState,
    focus: TopicCategoryId | null
  ) {
    if (!readyResult) return Promise.resolve();
    return requestDirections({
      mode: lastModeRef.current,
      contextState: ctx,
      topicCategory: focus,
      generationReason: "regenerate",
      lockedMasterTopic: readyResult.masterTopic.punchline,
      parentGenerationId: generationIdRef.current ?? generationId,
      clearCards: false,
      selectedTopicContext:
        selectedTopicContextRef.current ?? selectedTopicContext ?? undefined,
    });
  }

  const loading = sessionStatus === "generating" || loadingCandidates;
  const regenerating = sessionStatus === "generating" && Boolean(readyResult);
  const effectiveTopic = topicDraft;

  const selectedVariation =
    readyResult?.variations.find((v) => v.id === selectedVariationId) ?? null;

  const showStartOver =
    sessionStatus !== "idle" ||
    Boolean(topicDraft.trim()) ||
    Boolean(error) ||
    Boolean(readyResult) ||
    Boolean(candidates) ||
    Boolean(candidateDiagnostic) ||
    Boolean(atom);

  const hasCandidates = Boolean(candidates && candidates.length > 0);
  const hasInsufficient = Boolean(candidateDiagnostic);

  return {
    brandName,
    topicDraft: effectiveTopic,
    setTopicDraft,
    result: readyResult,
    readyResult,
    blockedResult: null,
    selectedVariationId,
    selectedVariation,
    loading,
    loadingCandidates,
    regenerating,
    error,
    savedNotice,
    similarTopicNotice,
    historyPersistNotice,
    sessionStatus,
    showStartOver,
    generationId,
    candidates,
    candidateCompleteness,
    candidateWarnings,
    candidateDiagnostic,
    selectedCandidateId,
    selectedTopicContext,
    hasCandidates,
    hasInsufficient,
    selectVariation,
    startOver,
    createFromTopic,
    autoGenerate,
    selectCandidate,
    regenerateIdeas,
    atom,
    atomValidation,
    atomRecordRevision,
    loadingAtom,
    reviewingAtom,
    confirmDirectionAndBuildAtom,
    approveMtAtom: (ack?: LimitationsAcknowledgement) =>
      reviewMtAtom("approve", ack),
    requestMtAtomChanges: () => reviewMtAtom("request_changes"),
    clearAtomStage: () => clearAtomStage(setters),
  };
}
