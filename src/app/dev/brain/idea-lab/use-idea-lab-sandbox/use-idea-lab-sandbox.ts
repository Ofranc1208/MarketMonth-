"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import type { AtomValidationReport, ContentAtom } from "@/brain/atom";
import type { TopicCategoryId } from "@/brain/content/topic-category";
import type { CompanyResearchImportV1 } from "@/brain/evaluation/company-research-assist";
import type {
  IdeaLabInspectResult,
  IdeaLabRun,
} from "@/brain/evaluation/idea-lab.types";
import type {
  IdeaLabCandidatesResult,
  TopicCandidate,
  TopicGenerationDiagnostic,
  TopicGenerationWarning,
} from "@/brain/evaluation/topic-candidate-types";
import {
  emptyExtraContextUi,
  type ExtraContextUiState,
} from "@/components/dashboard/marketing-topic/extra-context-client";

import { mapIdeaCandidateToVariation } from "../map-idea-to-variation";

import {
  buildContentAtomFromHandoff,
  buildLabHandoff,
  createAtomTraceStep,
  reviewContentAtom,
} from "./atom-stage-api";
import { fetchCandidates } from "./candidates-api";
import { fetchDirections } from "./directions-api";
import {
  fetchLabInspect,
  fetchLabRuns,
  resetLabHistoryRequest,
} from "./lab-inspect-api";
import { OBJECTIVE_REQUIRED_MESSAGE, plainError } from "./plain-error";
import { createResearchAssistActions } from "./research-assist-actions";

/** State + API orchestration for Idea Lab sandbox (not presentational). */
export function useIdeaLabSandbox() {
  const [inspect, setInspect] = useState<IdeaLabInspectResult | null>(null);
  const [run, setRun] = useState<IdeaLabRun | null>(null);
  const [runs, setRuns] = useState<IdeaLabRun[]>([]);
  const [topicDraft, setTopicDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingMode, setPendingMode] = useState<"automatic" | "manual" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [focusError, setFocusError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<TopicCandidate[] | null>(null);
  const [candidateCompleteness, setCandidateCompleteness] = useState<
    "complete" | "limited" | null
  >(null);
  const [candidateWarnings, setCandidateWarnings] = useState<
    TopicGenerationWarning[]
  >([]);
  const [candidateDiagnostic, setCandidateDiagnostic] =
    useState<TopicGenerationDiagnostic | null>(null);
  const [lastCandidatesResult, setLastCandidatesResult] =
    useState<IdeaLabCandidatesResult | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    null
  );
  const [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [compareId, setCompareId] = useState("");
  const [showPaths, setShowPaths] = useState(false);

  const [topicCategory, setTopicCategoryId] = useState<TopicCategoryId | null>(
    null
  );
  const [contextExpanded, setContextExpanded] = useState(false);
  const [contextState, setContextState] = useState<ExtraContextUiState>(
    emptyExtraContextUi
  );

  const [researchPrompt, setResearchPrompt] = useState<string | null>(null);
  const [researchPaste, setResearchPaste] = useState("");
  const [researchImport, setResearchImport] =
    useState<CompanyResearchImportV1 | null>(null);
  const [researchStatus, setResearchStatus] = useState<
    "idle" | "ready" | "error"
  >("idle");
  const [researchMessage, setResearchMessage] = useState<string | null>(null);
  const [loadingResearchPrompt, setLoadingResearchPrompt] = useState(false);

  const [atom, setAtom] = useState<ContentAtom | null>(null);
  const [atomValidation, setAtomValidation] =
    useState<AtomValidationReport | null>(null);
  const [atomRecordRevision, setAtomRecordRevision] = useState<number | null>(
    null
  );
  const [loadingAtom, setLoadingAtom] = useState(false);
  const [reviewingAtom, setReviewingAtom] = useState(false);
  const atomRequestIdRef = useRef(0);

  const refreshInspect = useCallback(async () => {
    const result = await fetchLabInspect();
    if (!result.ok) {
      setError(plainError(result.error, null));
      return;
    }
    setInspect(result.inspect);
    if (result.inspect.parseError) {
      setError(
        "The CSV structure is invalid. Open Test Inspector for details."
      );
    }
  }, []);

  const refreshRuns = useCallback(async () => {
    const result = await fetchLabRuns();
    if (result.ok) setRuns(result.runs);
  }, []);

  const openInspector = () => {
    setInspectorOpen(true);
    void refreshInspect();
    void refreshRuns();
  };

  const handleFocusChange = (value: TopicCategoryId | null) => {
    setTopicCategoryId(value);
    if (value) setFocusError(null);
  };

  const {
    buildResearchPrompt,
    copyResearchPrompt,
    validateResearchImport,
    clearResearchAssist,
  } = createResearchAssistActions({
    topicCategory,
    researchPrompt,
    researchPaste,
    setFocusError,
    setLoadingResearchPrompt,
    setResearchMessage,
    setResearchPrompt,
    setResearchStatus,
    setResearchImport,
    setResearchPaste,
  });

  const generateCandidates = async () => {
    if (!topicCategory) {
      setFocusError(OBJECTIVE_REQUIRED_MESSAGE);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    setFocusError(null);
    setPendingMode("automatic");
    setRun(null);
    setSelectedIdeaId(null);
    setSelectedCandidateId(null);
    setCandidates(null);
    setCandidateCompleteness(null);
    setCandidateWarnings([]);
    setCandidateDiagnostic(null);
    setLastCandidatesResult(null);
    try {
      const result = await fetchCandidates(topicCategory, researchImport);
      if (!result.ok) {
        if (result.code === "TOPIC_OBJECTIVE_REQUIRED") {
          setFocusError(result.error ?? OBJECTIVE_REQUIRED_MESSAGE);
          return;
        }
        setError(plainError(result.error, inspect));
        return;
      }
      const candidatesResult = result.candidates;
      setLastCandidatesResult(candidatesResult);
      if (candidatesResult.generation.status === "insufficient_context") {
        setCandidates([]);
        setCandidateCompleteness(null);
        setCandidateWarnings([]);
        setCandidateDiagnostic(candidatesResult.generation.diagnostic);
        setTopicDraft("");
        return;
      }
      setCandidates(candidatesResult.candidates);
      setCandidateCompleteness(candidatesResult.generation.completeness);
      setCandidateWarnings([...candidatesResult.generation.warnings]);
      setCandidateDiagnostic(null);
      setTopicDraft("");
    } finally {
      setLoading(false);
      setPendingMode(null);
    }
  };

  const generateDirections = async (args: {
    masterTitle: string;
    candidate?: TopicCandidate | null;
  }) => {
    if (!topicCategory) {
      setFocusError(OBJECTIVE_REQUIRED_MESSAGE);
      return;
    }
    if (!args.masterTitle.trim()) {
      setError("Enter or select a topic before generating directions.");
      return;
    }

    setLoading(true);
    setError(null);
    setPendingMode("manual");
    try {
      const selectedTopicContext = {
        topicId:
          args.candidate?.topicId ??
          selectedCandidateId ??
          `typed_${Date.now().toString(36)}`,
        masterTitle: args.masterTitle,
        objective: topicCategory,
        audience: args.candidate?.audience,
        audiencePain: args.candidate?.audiencePain,
        strategicAngle: args.candidate?.strategicAngle,
        relevanceReasons: args.candidate?.relevanceReasons,
        evidenceIds: args.candidate?.evidenceIds,
        subjectLabel: args.candidate?.subject?.label,
      };
      const result = await fetchDirections(topicCategory, selectedTopicContext);
      if (!result.ok) {
        if (result.code === "TOPIC_OBJECTIVE_REQUIRED") {
          setFocusError(result.error ?? OBJECTIVE_REQUIRED_MESSAGE);
          return;
        }
        setError(plainError(result.error, inspect));
        return;
      }
      const nextRun = result.run;
      setRun(nextRun);
      setTopicDraft(nextRun.generation.masterTopic || args.masterTitle);
      setSelectedIdeaId(null);
      if (nextRun.historyWarning && nextRun.generationSucceeded) {
        setError(nextRun.historyWarning);
      } else if (
        nextRun.generationSucceeded &&
        nextRun.historyPersisted === false
      ) {
        setError(
          nextRun.persistenceError
            ? `Ideas generated, but Lab history was not persisted: ${nextRun.persistenceError}`
            : "Ideas generated, but Lab history was not persisted."
        );
      }
      await refreshRuns();
      await refreshInspect();
    } finally {
      setLoading(false);
      setPendingMode(null);
    }
  };

  const onSelectCandidate = (candidate: TopicCandidate) => {
    setSelectedCandidateId(candidate.topicId);
    setTopicDraft(candidate.title);
    void generateDirections({
      masterTitle: candidate.title,
      candidate,
    });
  };

  const resetLabHistory = () => {
    if (
      !confirm(
        "Clear only Idea Lab history? Product topic history is untouched."
      )
    ) {
      return;
    }
    void (async () => {
      const result = await resetLabHistoryRequest();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      await refreshInspect();
    })();
  };

  const variations = useMemo(
    () => (run?.generation.ideas ?? []).map(mapIdeaCandidateToVariation),
    [run]
  );

  const selectedIdea = run?.generation.ideas.find(
    (i) => i.id === selectedIdeaId
  );
  const selectedTitle =
    selectedIdea?.specificTopic ||
    selectedIdea?.punchline ||
    "Selected idea";

  const stampAtomTrace = useCallback(
    (nextAtom: ContentAtom, status: "success" | "error") => {
      setRun((prev) => {
        if (!prev) return prev;
        const step = createAtomTraceStep(prev, nextAtom, status);
        return { ...prev, trace: [...(prev.trace ?? []), step] };
      });
    },
    []
  );

  const confirmDirectionAndBuildAtom = async (ideaId: string) => {
    setSelectedIdeaId(ideaId);
    if (!run) {
      setError("Select a direction from the six ideas before building an atom.");
      return;
    }
    const handoff = buildLabHandoff(run, variations, topicCategory, ideaId);
    if (!handoff) {
      setError("Select a direction from the six ideas before building an atom.");
      return;
    }

    atomRequestIdRef.current += 1;
    const requestId = atomRequestIdRef.current;
    setLoadingAtom(true);
    setError(null);
    setAtom(null);
    setAtomValidation(null);
    try {
      const result = await buildContentAtomFromHandoff(handoff, ideaId);
      if (atomRequestIdRef.current !== requestId) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAtom(result.atom);
      setAtomValidation(result.validation);
      setAtomRecordRevision(result.recordRevision);
      stampAtomTrace(result.atom, "success");
    } catch {
      if (atomRequestIdRef.current !== requestId) return;
      setError("Network error while building Content Atom");
    } finally {
      if (atomRequestIdRef.current === requestId) {
        setLoadingAtom(false);
      }
    }
  };

  const reviewLabAtom = async (
    action: "approve" | "request_changes" | "reject",
    limitationsAcknowledgement?: import("@/brain/atom").LimitationsAcknowledgement
  ) => {
    if (!atom) return;
    setReviewingAtom(true);
    setError(null);
    try {
      const result = await reviewContentAtom(
        atom,
        action,
        atomRecordRevision,
        limitationsAcknowledgement
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAtom(result.atom);
      setAtomRecordRevision(result.recordRevision);
    } catch {
      setError("Network error while reviewing Content Atom");
    } finally {
      setReviewingAtom(false);
    }
  };

  const clearAtomStage = () => {
    setAtom(null);
    setAtomValidation(null);
    setAtomRecordRevision(null);
    setSelectedIdeaId(null);
  };

  const hasDirections = variations.length > 0 && !loading && !atom;
  const hasCandidates = Boolean(candidates && candidates.length > 0);
  const hasInsufficient =
    Boolean(candidateDiagnostic) && !hasCandidates && !hasDirections && !atom;
  const fixtureBlocked = Boolean(inspect?.parseError);

  return {
    inspect,
    run,
    runs,
    topicDraft,
    setTopicDraft,
    loading,
    pendingMode,
    error,
    focusError,
    candidates,
    candidateCompleteness,
    candidateWarnings,
    candidateDiagnostic,
    lastCandidatesResult,
    selectedCandidateId,
    selectedIdeaId,
    setSelectedIdeaId,
    inspectorOpen,
    setInspectorOpen,
    compareId,
    setCompareId,
    showPaths,
    setShowPaths,
    topicCategory,
    contextExpanded,
    setContextExpanded,
    contextState,
    setContextState,
    researchPrompt,
    researchPaste,
    setResearchPaste,
    researchImport,
    researchStatus,
    researchMessage,
    loadingResearchPrompt,
    buildResearchPrompt,
    copyResearchPrompt,
    validateResearchImport,
    clearResearchAssist,
    openInspector,
    handleFocusChange,
    generateCandidates,
    generateDirections,
    onSelectCandidate,
    resetLabHistory,
    variations,
    selectedTitle,
    hasDirections,
    hasCandidates,
    hasInsufficient,
    fixtureBlocked,
    atom,
    atomValidation,
    atomRecordRevision,
    loadingAtom,
    reviewingAtom,
    confirmDirectionAndBuildAtom,
    approveLabAtom: (
      ack?: import("@/brain/atom").LimitationsAcknowledgement
    ) => reviewLabAtom("approve", ack),
    requestLabAtomChanges: () => reviewLabAtom("request_changes"),
    clearAtomStage,
  };
}
