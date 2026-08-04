import type { ContentAtom } from "../content-atom.schema";

import {
  engagementAssertedTexts,
  narrativeAssertedTexts,
} from "./asserted-surfaces";
import {
  collectAssertedText,
  findAssertedBannedClaims,
  findClaimLikeFraming,
} from "./banned-claims";
import { gate, TEMPLATE_ECHOES } from "./gate-helpers";
import type { AtomValidationViolation, GateResult } from "./types";

export type ClaimsFramingResult = {
  framingHits: Array<{ path: string; snippet: string }>;
  mod: ContentAtom["narrativeModules"][keyof ContentAtom["narrativeModules"]] | undefined;
  strat: NonNullable<ContentAtom["engagementBlueprint"]["strategy"]> | undefined;
  asserted: string;
};

export function runClaimsFramingGates(
  atom: ContentAtom,
  violations: AtomValidationViolation[],
  gateResults: GateResult[]
): ClaimsFramingResult {
  const mod = atom.narrativeModules[atom.lineage.angle];
  const framingTargets: Array<{ path: string; text: string }> = [];
  if (mod) {
    for (const [i, d] of mod.importantDistinctions.entries()) {
      framingTargets.push({
        path: `narrativeModules.${atom.lineage.angle}.importantDistinctions[${i}]`,
        text: `${d.thisIs} ${d.thisIsNot}`,
      });
    }
    for (const [i, m] of mod.commonMisunderstandings.entries()) {
      // Scan correction only — misunderstanding may quote the false claim.
      framingTargets.push({
        path: `narrativeModules.${atom.lineage.angle}.commonMisunderstandings[${i}].correction`,
        text: m.correction,
      });
    }
    const spine = mod.canonicalNarrativeSpine;
    framingTargets.push(
      { path: "canonicalNarrativeSpine.setup", text: spine.setup },
      { path: "canonicalNarrativeSpine.explanation", text: spine.explanation },
      { path: "canonicalNarrativeSpine.keyInsight", text: spine.keyInsight }
    );
  }
  const strat = atom.engagementBlueprint.strategy;
  if (strat) {
    framingTargets.push(
      {
        path: "engagementBlueprint.strategy.internalAudienceTrigger",
        text: strat.internalAudienceTrigger,
      },
      {
        path: "engagementBlueprint.strategy.contentPayoff",
        text: strat.contentPayoff.expectedValue,
      }
    );
  }
  // Boundary lists (prohibitedInterpretations / mustNotImply) intentionally
  // name banned phrases — do not treat them as asserted framing.
  if (atom.distributionContract.ctaIntent) {
    framingTargets.push({
      path: "distributionContract.ctaIntent",
      text: atom.distributionContract.ctaIntent,
    });
  }

  const framingHits = findClaimLikeFraming(framingTargets);
  for (const hit of framingHits) {
    violations.push({
      code: "claim_like_framing",
      path: hit.path,
      message: `claim-like framing without evidence citation: ${hit.snippet}`,
      severity: "warning",
    });
  }
  gateResults.push(
    gate(
      "claim_like_framing",
      framingHits.length ? "warn" : "pass",
      framingHits.length
        ? `${framingHits.length} claim-like framing hit(s)`
        : "no claim-like framing detected",
      framingHits.length ? "warning" : "info"
    )
  );

  // Do NOT scan mustNotImply / forbiddenClaims / prohibitedInterpretations —
  // those lists intentionally name banned phrases as boundaries, not assertions.
  const asserted = collectAssertedText({
    audience_state: atom.kernel.audience_state,
    audience_problem: atom.kernel.audience_problem,
    why_problem_exists: atom.kernel.why_problem_exists,
    core_tension: atom.kernel.core_tension,
    central_claim: atom.kernel.central_claim.canonical_wording,
    belief_shift_to: atom.kernel.belief_shift.to,
    resolution: atom.kernel.resolution,
    payoff: atom.kernel.payoff,
    claimTexts: atom.claimLedger.claims.map((c) => c.statement),
    extraTexts: [
      ...narrativeAssertedTexts(atom),
      ...engagementAssertedTexts(atom),
    ],
  });

  const bannedHits = findAssertedBannedClaims(
    asserted,
    atom.safety.banned_claims
  );
  for (const banned of bannedHits) {
    violations.push({
      code: "banned_claim_asserted",
      path: "kernel",
      message: `banned claim asserted: ${banned}`,
      severity: "error",
    });
  }
  gateResults.push(
    gate(
      "banned_claims",
      bannedHits.length ? "fail" : "pass",
      bannedHits.length ? "banned claim asserted" : "banned claims clear",
      bannedHits.length ? "error" : "info"
    )
  );

  const fullText = `${asserted} \n ${atom.kernel.belief_shift.from.toLowerCase()}`;
  for (const echo of TEMPLATE_ECHOES) {
    if (fullText.includes(echo)) {
      violations.push({
        code: "template_echo",
        path: "kernel.belief_shift",
        message: `hollow v1 template echo detected: ${echo}`,
        severity: "error",
      });
    }
  }

  // Near-duplicate claims
  const statements = atom.claimLedger.claims.map((c) =>
    c.statement.toLowerCase().replace(/\s+/g, " ").trim()
  );
  for (let i = 0; i < statements.length; i++) {
    for (let j = i + 1; j < statements.length; j++) {
      const a = statements[i]!;
      const b = statements[j]!;
      if (a.slice(0, 48) === b.slice(0, 48) || a === b) {
        violations.push({
          code: "duplicate_claim",
          path: `claimLedger.claims[${j}]`,
          message: "near-duplicate claim rejected (anti-padding)",
          severity: "warning",
        });
      }
    }
  }

  return { framingHits, mod, strat, asserted };
}
