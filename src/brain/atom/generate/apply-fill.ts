import { shortHash } from "@/brain/content/evidence";
import { wordSafeClamp as clamp } from "@/brain/lib/word-safe-clamp";

import type { AtomBuildEnvelope } from "../build-envelope";
import {
  ATOM_PROMPT_VERSION,
  computeMessageHash,
  type AtomClaim,
  type ContentAtom,
  type NarrativeModule,
} from "../content-atom.schema";

import type { GeneratedAtomFill } from "./types";

/** Merge constrained LLM fill into a skeleton atom (server recomputes hash). */
export function applyGeneratedFill(
  skeleton: ContentAtom,
  fill: GeneratedAtomFill,
  envelope: AtomBuildEnvelope
): ContentAtom {
  const evidenceIds = new Set(
    envelope.evidence.map((e) => e.evidence_id)
  );
  const capById = new Map(
    envelope.claimCapabilities.map((c) => [c.claimRuleId, c] as const)
  );

  const claims: AtomClaim[] = [];
  const seenStatements = new Set<string>();
  for (const c of fill.supporting_claims ?? []) {
    if (!c || typeof c.claimRuleId !== "string") continue;
    const cap = capById.get(c.claimRuleId);
    if (!cap) continue;
    const statement = clamp(c.expressedStatement || "", 400);
    if (!statement) continue;
    const norm = statement.toLowerCase().replace(/\s+/g, " ");
    if (seenStatements.has(norm)) continue;
    // Near-duplicate: share first 48 chars with an existing claim
    const prefix = norm.slice(0, 48);
    if ([...seenStatements].some((s) => s.startsWith(prefix) || prefix.startsWith(s.slice(0, 48)))) {
      continue;
    }
    // Jaccard token overlap with any kept claim
    const tokens = new Set(norm.split(/\s+/).filter((w) => w.length > 2));
    let jaccardDup = false;
    for (const prev of seenStatements) {
      const pt = new Set(prev.split(/\s+/).filter((w) => w.length > 2));
      let inter = 0;
      for (const t of tokens) if (pt.has(t)) inter += 1;
      const union = tokens.size + pt.size - inter;
      if (union > 0 && inter / union >= 0.72) {
        jaccardDup = true;
        break;
      }
    }
    if (jaccardDup) continue;
    seenStatements.add(norm);
    const ids = cap.evidenceIds.filter((id) => evidenceIds.has(id));
    if (ids.length === 0) continue;
    claims.push({
      claimId: `cl_${shortHash(`${c.claimRuleId}|${statement}`)}`,
      claimRuleId: c.claimRuleId,
      statement,
      classification: c.claim_type ?? "observed",
      evidenceIds: ids,
      qualificationRequired: Boolean(cap.requiredQualification),
      qualificationText: cap.requiredQualification,
      narrativeRole: clamp(c.narrativeRole || "support", 80),
    });
    if (claims.length >= 8) break;
  }

  const supporting_proof = claims.slice(0, 8).map((c) => ({
    proof_id: c.evidenceIds[0]!,
    meaning: clamp(c.statement, 400),
    evidence_id: c.evidenceIds[0]!,
  }));

  const proofs =
    supporting_proof.length > 0
      ? supporting_proof
      : skeleton.kernel.supporting_proof;

  const angle = skeleton.lineage.angle;
  const spine = fill.narrative_spine ?? {
    triggerConcept: "",
    setup: "",
    problem: "",
    explanation: "",
    keyInsight: "",
    resolution: "",
    takeaway: "",
  };

  const narrativeModule: NarrativeModule = {
    keyQuestion: clamp(fill.key_question || "", 400),
    supportingPoints: (fill.supporting_points ?? [])
      .filter(
        (p) =>
          p &&
          typeof p.evidence_id === "string" &&
          evidenceIds.has(p.evidence_id)
      )
      .map((p) => ({
        point: clamp(p.point, 400),
        explanation: clamp(p.explanation, 800),
        evidence_id: p.evidence_id,
      }))
      .slice(0, 12),
    importantDistinctions: (fill.important_distinctions ?? [])
      .map((d) => ({
        thisIs: clamp(d.thisIs, 400),
        thisIsNot: clamp(d.thisIsNot, 400),
      }))
      .filter((d) => d.thisIs || d.thisIsNot)
      .slice(0, 8),
    commonMisunderstandings: (fill.common_misunderstandings ?? [])
      .map((m) => ({
        misunderstanding: clamp(m.misunderstanding, 400),
        correction: clamp(m.correction, 400),
      }))
      .filter((m) => m.misunderstanding || m.correction)
      .slice(0, 8),
    framework: (fill.framework ?? []).map((s) => clamp(s, 500)).filter(Boolean).slice(0, 12),
    steps: (fill.steps ?? []).map((s) => clamp(s, 500)).filter(Boolean).slice(0, 12),
    comparisonCriteria: (fill.comparison_criteria ?? [])
      .map((s) => clamp(s, 500))
      .filter(Boolean)
      .slice(0, 12),
    objections: (fill.objections ?? [])
      .map((s) => clamp(s, 400))
      .filter(Boolean)
      .slice(0, 12),
    canonicalNarrativeSpine: {
      triggerConcept: clamp(spine.triggerConcept, 400),
      setup: clamp(spine.setup || fill.audience_problem || "", 800),
      problem: clamp(spine.problem || fill.audience_problem || "", 800),
      explanation: clamp(spine.explanation || fill.why_problem_exists || "", 800),
      keyInsight: clamp(spine.keyInsight || fill.central_claim || "", 400),
      resolution: clamp(spine.resolution || fill.resolution || "", 800),
      takeaway: clamp(spine.takeaway || fill.payoff || "", 400),
    },
  };

  const es = fill.engagement_strategy;
  const dist = fill.distribution;

  const next: ContentAtom = {
    ...skeleton,
    lineage: {
      ...skeleton.lineage,
      promptVersion: ATOM_PROMPT_VERSION,
      createdBy: "model_assisted",
    },
    kernel: {
      ...skeleton.kernel,
      audience_state: clamp(
        fill.audience_state || skeleton.kernel.audience_state,
        400
      ),
      audience_problem: clamp(
        fill.audience_problem || skeleton.kernel.audience_problem,
        600
      ),
      why_problem_exists: clamp(fill.why_problem_exists || "", 800),
      core_tension: clamp(
        fill.core_tension || skeleton.kernel.core_tension,
        600
      ),
      central_claim: {
        ...skeleton.kernel.central_claim,
        meaning: clamp(
          fill.central_claim || skeleton.kernel.central_claim.meaning,
          400
        ),
        canonical_wording: clamp(
          fill.central_claim ||
            skeleton.kernel.central_claim.canonical_wording,
          400
        ),
        // Central claim is a belief thesis — default opinion unless skeleton already set.
        claim_type: skeleton.kernel.central_claim.claim_type || "opinion",
      },
      belief_shift: {
        from: clamp(
          fill.belief_shift?.from || skeleton.kernel.belief_shift.from,
          200
        ),
        to: clamp(
          fill.belief_shift?.to || skeleton.kernel.belief_shift.to,
          200
        ),
      },
      resolution: clamp(fill.resolution || skeleton.kernel.resolution, 400),
      payoff: clamp(fill.payoff || skeleton.kernel.payoff, 600),
      supporting_proof: proofs,
      intended_action: clamp(
        fill.intended_action || skeleton.kernel.intended_action,
        280
      ),
      hook_strategy: {
        ...skeleton.kernel.hook_strategy,
        planted_question: clamp(
          fill.planted_question ||
            skeleton.kernel.hook_strategy.planted_question,
          280
        ),
        opening_intent: clamp(
          fill.opening_intent || skeleton.kernel.hook_strategy.opening_intent,
          400
        ),
        resolution: clamp(
          fill.hook_resolution || skeleton.kernel.hook_strategy.resolution,
          400
        ),
      },
    },
    narrativeModules: {
      ...skeleton.narrativeModules,
      [angle]: narrativeModule,
    },
    engagementBlueprint: {
      ...skeleton.engagementBlueprint,
      visual_concept: clamp(
        fill.visual_concept || skeleton.engagementBlueprint.visual_concept,
        400
      ),
      opening_device: clamp(
        fill.opening_intent ||
          skeleton.engagementBlueprint.opening_device ||
          "",
        280
      ),
      strategy: {
        internalAudienceTrigger: clamp(
          es?.internalAudienceTrigger ||
            skeleton.engagementBlueprint.strategy?.internalAudienceTrigger ||
            "",
          400
        ),
        externalTriggerConcept: clamp(
          es?.externalTriggerConcept ||
            skeleton.engagementBlueprint.strategy?.externalTriggerConcept ||
            "",
          400
        ),
        desiredConsumptionAction: clamp(
          es?.desiredConsumptionAction || "understand_then_decide",
          280
        ),
        actionFriction: clamp(es?.actionFriction || "", 280),
        contentPayoff: {
          expectedValue: clamp(
            es?.contentPayoff?.expectedValue || fill.payoff || "",
            400
          ),
          insightValue: clamp(es?.contentPayoff?.insightValue || "", 400) || undefined,
          practicalValue:
            clamp(es?.contentPayoff?.practicalValue || "", 400) || undefined,
          emotionalValue:
            clamp(es?.contentPayoff?.emotionalValue || "", 400) || undefined,
        },
        meaningfulAudienceInvestment:
          clamp(es?.meaningfulAudienceInvestment || "", 280) || undefined,
        continuationTrigger:
          clamp(es?.continuationTrigger || "", 280) || undefined,
        ethicalBoundaries: (es?.ethicalBoundaries ?? [])
          .map((b) => clamp(b, 280))
          .filter(Boolean)
          .slice(0, 12),
      },
    },
    claimLedger: {
      claims: claims.length > 0 ? claims : skeleton.claimLedger.claims,
      evidenceRefs: envelope.evidence.map((e) => e.evidence_id),
      missingInformation: uniqueStrings([
        ...skeleton.claimLedger.missingInformation,
        ...(fill.missing_information ?? []),
      ]),
      complianceNotes: skeleton.claimLedger.complianceNotes,
      forbiddenClaims: [...envelope.banned_claims],
      mustNotImply: uniqueStrings([
        ...skeleton.claimLedger.mustNotImply,
        ...(dist?.mustNotImply ?? []),
      ]),
    },
    distributionContract: {
      ...skeleton.distributionContract,
      requiredInvariants: (dist?.requiredInvariants?.length
        ? dist.requiredInvariants
        : skeleton.distributionContract.requiredInvariants
      )
        .map((s) => clamp(s, 400))
        .filter(Boolean)
        .slice(0, 16),
      adaptableElements: (dist?.adaptableElements?.length
        ? dist.adaptableElements
        : skeleton.distributionContract.adaptableElements
      )
        .map((s) => clamp(s, 400))
        .filter(Boolean)
        .slice(0, 16),
      brandVoiceConstraints: (dist?.brandVoiceConstraints?.length
        ? dist.brandVoiceConstraints
        : skeleton.distributionContract.brandVoiceConstraints
      )
        .map((s) => clamp(s, 280))
        .filter(Boolean)
        .slice(0, 12),
      prohibitedInterpretations: (dist?.prohibitedInterpretations?.length
        ? dist.prohibitedInterpretations
        : skeleton.distributionContract.prohibitedInterpretations
      )
        .map((s) => clamp(s, 400))
        .filter(Boolean)
        .slice(0, 16),
      mustNotImply: (dist?.mustNotImply?.length
        ? dist.mustNotImply
        : skeleton.distributionContract.mustNotImply
      )
        .map((s) => clamp(s, 400))
        .filter(Boolean)
        .slice(0, 16),
      ctaIntent: clamp(
        dist?.ctaIntent || skeleton.distributionContract.ctaIntent || "",
        280
      ),
      ctaBoundaries: (dist?.ctaBoundaries?.length
        ? dist.ctaBoundaries
        : skeleton.distributionContract.ctaBoundaries
      )
        .map((s) => clamp(s, 280))
        .filter(Boolean)
        .slice(0, 12),
    },
    missing_information: uniqueStrings([
      ...skeleton.missing_information,
      ...(fill.missing_information ?? []),
    ]),
    buildStatus: "draft",
  };

  next.message_hash = computeMessageHash(next);
  return next;
}

function uniqueStrings(values: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of values) {
    const t = v.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}
