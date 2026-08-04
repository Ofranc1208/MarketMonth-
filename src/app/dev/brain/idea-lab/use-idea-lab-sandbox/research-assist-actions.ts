import type { TopicCategoryId } from "@/brain/content/topic-category";
import type { CompanyResearchImportV1 } from "@/brain/evaluation/company-research-assist";

import { OBJECTIVE_REQUIRED_MESSAGE } from "./plain-error";
import {
  fetchResearchPrompt,
  validateResearchImportRequest,
} from "./research-assist-api";

type ResearchAssistDeps = {
  topicCategory: TopicCategoryId | null;
  researchPrompt: string | null;
  researchPaste: string;
  setFocusError: (value: string | null) => void;
  setLoadingResearchPrompt: (value: boolean) => void;
  setResearchMessage: (value: string | null) => void;
  setResearchPrompt: (value: string | null) => void;
  setResearchStatus: (value: "idle" | "ready" | "error") => void;
  setResearchImport: (value: CompanyResearchImportV1 | null) => void;
  setResearchPaste: (value: string) => void;
};

export function createResearchAssistActions(deps: ResearchAssistDeps) {
  const buildResearchPrompt = async () => {
    if (!deps.topicCategory) {
      deps.setFocusError(OBJECTIVE_REQUIRED_MESSAGE);
      deps.setResearchStatus("error");
      deps.setResearchMessage(OBJECTIVE_REQUIRED_MESSAGE);
      return;
    }
    deps.setLoadingResearchPrompt(true);
    deps.setResearchMessage(null);
    try {
      const result = await fetchResearchPrompt(deps.topicCategory);
      if (!result.ok) {
        if (result.code === "TOPIC_OBJECTIVE_REQUIRED") {
          deps.setFocusError(result.error ?? OBJECTIVE_REQUIRED_MESSAGE);
        }
        deps.setResearchStatus("error");
        deps.setResearchMessage(result.error);
        return;
      }
      deps.setResearchPrompt(result.prompt);
      deps.setResearchStatus("idle");
      deps.setResearchMessage("Prompt ready — copy into ChatGPT or Gemini.");
    } finally {
      deps.setLoadingResearchPrompt(false);
    }
  };

  const copyResearchPrompt = async () => {
    if (!deps.researchPrompt) {
      await buildResearchPrompt();
      return;
    }
    try {
      await navigator.clipboard.writeText(deps.researchPrompt);
      deps.setResearchMessage("Prompt copied.");
    } catch {
      deps.setResearchMessage("Copy failed — select the prompt preview manually.");
    }
  };

  const validateResearchImport = async () => {
    deps.setResearchMessage(null);
    const result = await validateResearchImportRequest(deps.researchPaste);
    if (!result.ok) {
      deps.setResearchImport(null);
      deps.setResearchStatus("error");
      deps.setResearchMessage(result.error);
      return;
    }
    deps.setResearchImport(result.researchImport);
    deps.setResearchStatus("ready");
    deps.setResearchMessage(
      `Validated ${result.findingCount} finding(s). Run Auto-generate to apply.`
    );
  };

  const clearResearchAssist = () => {
    deps.setResearchPrompt(null);
    deps.setResearchPaste("");
    deps.setResearchImport(null);
    deps.setResearchStatus("idle");
    deps.setResearchMessage(null);
  };

  return {
    buildResearchPrompt,
    copyResearchPrompt,
    validateResearchImport,
    clearResearchAssist,
  };
}
