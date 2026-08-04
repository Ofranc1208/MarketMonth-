export type GeneratedSupportingClaim = {
  claimRuleId: string;
  expressedStatement: string;
  narrativeRole: string;
  claim_type: "observed" | "inferred" | "recommended";
};

export type GeneratedAtomFill = {
  audience_state: string;
  audience_problem: string;
  why_problem_exists: string;
  core_tension: string;
  central_claim: string;
  belief_shift: { from: string; to: string };
  resolution: string;
  payoff: string;
  supporting_claims: GeneratedSupportingClaim[];
  intended_action: string;
  planted_question: string;
  opening_intent: string;
  hook_resolution: string;
  key_question: string;
  supporting_points: Array<{
    point: string;
    explanation: string;
    evidence_id: string;
  }>;
  important_distinctions: Array<{ thisIs: string; thisIsNot: string }>;
  common_misunderstandings: Array<{
    misunderstanding: string;
    correction: string;
  }>;
  framework: string[];
  steps: string[];
  comparison_criteria: string[];
  objections: string[];
  narrative_spine: {
    triggerConcept: string;
    setup: string;
    problem: string;
    explanation: string;
    keyInsight: string;
    resolution: string;
    takeaway: string;
  };
  engagement_strategy: {
    internalAudienceTrigger: string;
    externalTriggerConcept: string;
    desiredConsumptionAction: string;
    actionFriction: string;
    contentPayoff: {
      expectedValue: string;
      insightValue: string;
      practicalValue: string;
      emotionalValue: string;
    };
    meaningfulAudienceInvestment: string;
    continuationTrigger: string;
    ethicalBoundaries: string[];
  };
  distribution: {
    requiredInvariants: string[];
    adaptableElements: string[];
    brandVoiceConstraints: string[];
    prohibitedInterpretations: string[];
    mustNotImply: string[];
    ctaIntent: string;
    ctaBoundaries: string[];
  };
  visual_concept: string;
  missing_information: string[];
  self_assessed_status: "complete" | "limited" | "insufficient";
};

export type GenerateAtomResult =
  | { ok: true; fill: GeneratedAtomFill; provider: "openai"; model: string }
  | { ok: false; reason: string; provider: "none" };
