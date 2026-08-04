import type { ContentAtom } from "../content-atom.schema";

/**
 * Texts the brand asserts. Misunderstanding labels (wrong beliefs being
 * corrected) are exempt — same spirit as belief_shift.from.
 * Ethical boundary lists name bans intentionally and are also exempt.
 */
export function narrativeAssertedTexts(atom: ContentAtom): string[] {
  const mod = atom.narrativeModules[atom.lineage.angle];
  if (!mod) return [];
  const spine = mod.canonicalNarrativeSpine;
  return [
    mod.keyQuestion,
    ...mod.supportingPoints.flatMap((p) => [p.point, p.explanation]),
    ...mod.importantDistinctions.flatMap((d) => [d.thisIs, d.thisIsNot]),
    // Only the correction is asserted; the misconception may quote bans.
    ...mod.commonMisunderstandings.map((m) => m.correction),
    ...mod.framework,
    ...mod.steps,
    ...mod.comparisonCriteria,
    ...mod.objections,
    spine.triggerConcept,
    spine.setup,
    spine.problem,
    spine.explanation,
    spine.keyInsight,
    spine.resolution,
    spine.takeaway,
  ];
}

export function engagementAssertedTexts(atom: ContentAtom): string[] {
  const s = atom.engagementBlueprint.strategy;
  if (!s) return [];
  return [
    s.internalAudienceTrigger,
    s.externalTriggerConcept,
    s.desiredConsumptionAction,
    s.actionFriction,
    s.contentPayoff.expectedValue,
    s.contentPayoff.insightValue ?? "",
    s.contentPayoff.practicalValue ?? "",
    s.contentPayoff.emotionalValue ?? "",
    s.meaningfulAudienceInvestment ?? "",
    s.continuationTrigger ?? "",
    // ethicalBoundaries intentionally name banned phrases — do not scan.
  ];
}
