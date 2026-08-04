import { callBrainLlm } from "@/brain/llm/openai-client";
import { resolveModel } from "@/brain/policy/model-registry";
import { tokenBudget } from "@/brain/policy/token-budgets";

import type { AtomBuildEnvelope } from "../build-envelope";
import {
  ATOM_PROMPT_VERSION,
  type ContentAtom,
} from "../content-atom.schema";

import { KERNEL_JSON_SCHEMA } from "./json-schema";
import {
  CONTENT_ATOM_GENERATE_SYSTEM,
  categoryJobClause,
} from "./system-prompt";
import type { GeneratedAtomFill, GenerateAtomResult } from "./types";

/**
 * Constrained LLM fill bound to envelope claim capabilities / evidence IDs.
 */
export async function generateAtomFromEnvelope(input: {
  envelope: AtomBuildEnvelope;
  skeleton: ContentAtom;
  apiKey?: string;
  companyId?: string;
}): Promise<GenerateAtomResult> {
  const apiKey = input.apiKey ?? process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, reason: "OPENAI_API_KEY missing", provider: "none" };
  }

  if (
    input.envelope.preflight.status === "insufficient" ||
    input.envelope.preflight.status === "direction_conflict"
  ) {
    return {
      ok: false,
      reason: `preflight_${input.envelope.preflight.status}`,
      provider: "none",
    };
  }

  const model = resolveModel("contentAtomLlm");
  const job = categoryJobClause(input.envelope.topic.topicCategory);
  const userPayload = {
    brand: input.envelope.brand,
    banned_claims: input.envelope.banned_claims,
    brand_constraints: input.envelope.brandConstraints,
    build_policy_version: input.envelope.buildPolicyVersion,
    prompt_version: ATOM_PROMPT_VERSION,
    topic_category: input.envelope.topic.topicCategory ?? null,
    category_job: job || null,
    selected_topic: input.envelope.topic.masterTitle,
    selected_direction: {
      angle: input.envelope.direction.angle,
      requirements: input.envelope.direction.requirementsText,
      punchline: input.envelope.direction.punchline,
      brief: input.envelope.direction.brief,
      audience_problem: input.envelope.direction.audienceProblem,
      strategic_purpose: input.envelope.direction.strategicPurpose,
      audience_tension: input.envelope.direction.audienceTension,
      question_answered: input.envelope.direction.questionAnswered,
      thesis_hypothesis: input.envelope.direction.thesisHypothesis,
      intended_payoff: input.envelope.direction.intendedPayoff,
    },
    evidence: input.envelope.evidence,
    claimCapabilities: input.envelope.claimCapabilities,
    skeleton_claim_id: input.skeleton.kernel.central_claim.claim_id,
    cta_preferred: input.envelope.cta_preferred,
  };

  const system = job
    ? `${CONTENT_ATOM_GENERATE_SYSTEM}\n${job}`
    : CONTENT_ATOM_GENERATE_SYSTEM;

  const result = await callBrainLlm({
    apiKey,
    model,
    system,
    user: JSON.stringify(userPayload),
    jsonSchema: KERNEL_JSON_SCHEMA,
    maxOutputTokens: tokenBudget("atom"),
    timeoutMs: 90_000,
    maxRetries: 1,
    costScope: input.companyId
      ? { companyId: input.companyId }
      : { companyId: input.envelope.identity.company_id },
  });

  if (!result.ok || !result.raw) {
    return {
      ok: false,
      reason: result.ok ? "empty_response" : `${result.reason}: ${result.detail}`,
      provider: "none",
    };
  }

  try {
    const fill = JSON.parse(result.raw) as GeneratedAtomFill;
    if (!fill || typeof fill.central_claim !== "string") {
      return { ok: false, reason: "parse_shape", provider: "none" };
    }
    return { ok: true, fill, provider: "openai", model };
  } catch {
    return { ok: false, reason: "json_parse", provider: "none" };
  }
}
