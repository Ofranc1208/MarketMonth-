import type { AtomBuildEnvelope } from "../build-envelope";
import type { ContentAtom } from "../content-atom.schema";

import { runClaimsFramingGates } from "./gates-claims-framing";
import { runEngagementDistributionGates } from "./gates-engagement-distribution";
import {
  runEarlyFidelityGates,
  runLateFidelityGates,
} from "./gates-fidelity";
import {
  runClosedWorldGate,
  runIdentityTenantGate,
  runPreflightGate,
  runSchemaAndNormalize,
  type PipelineAccum,
} from "./gates-identity-preflight";
import { resolveBuildStatusAndFinalize } from "./gates-status";
import type { AtomValidationReport } from "./types";

function isEarlyValidationReport(
  result: PipelineAccum | AtomValidationReport
): result is AtomValidationReport {
  return "buildStatus" in result && "ok" in result;
}

/**
 * Closed-world atom validation pipeline.
 * Application-owned status: selfAssessed may only demote.
 * Must not import from src/brain/evaluation/ (cycle risk via barrel).
 */
export function runAtomValidationPipeline(input: {
  atom: ContentAtom;
  envelope: AtomBuildEnvelope;
  selfAssessed?: "complete" | "limited" | "insufficient";
}): AtomValidationReport {
  const schemaResult = runSchemaAndNormalize({ atom: input.atom });
  if (isEarlyValidationReport(schemaResult)) {
    return schemaResult;
  }

  const { atom, violations, gateResults } = schemaResult;

  runIdentityTenantGate(atom, input.envelope, violations, gateResults);

  const preflightEarly = runPreflightGate(
    atom,
    input.envelope,
    violations,
    gateResults
  );
  if (preflightEarly) return preflightEarly;

  runClosedWorldGate(atom, input.envelope, violations, gateResults);

  const { framingHits, mod, strat } = runClaimsFramingGates(
    atom,
    violations,
    gateResults
  );

  const earlyFidelity = runEarlyFidelityGates(
    atom,
    input.envelope,
    mod,
    violations,
    gateResults
  );

  const { channelHit } = runEngagementDistributionGates(
    atom,
    strat,
    earlyFidelity.thinEnvelope,
    violations,
    gateResults
  );

  const lateFidelity = runLateFidelityGates(
    atom,
    input.envelope,
    violations,
    gateResults
  );

  return resolveBuildStatusAndFinalize({
    atom,
    envelope: input.envelope,
    selfAssessed: input.selfAssessed,
    violations,
    gateResults,
    framingHitsLength: framingHits.length,
    directionOk: earlyFidelity.directionOk,
    distinct: lateFidelity.distinct,
    shiftDiffers: lateFidelity.shiftDiffers,
    categoryFidelityWarn: lateFidelity.categoryFidelityWarn,
    depthOk: lateFidelity.depthOk,
    validClaims: lateFidelity.validClaims,
    promiseGate: lateFidelity.promiseGate,
    channelHit,
  });
}
