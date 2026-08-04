import type { AtomBuildEnvelope } from "../build-envelope";
import { buildAtomCraftReport } from "../craft-score";
import {
  computeMessageHash,
  type BuildStatus,
  type ContentAtom,
} from "../content-atom.schema";
import { buildSpecialtyResearchHandoff } from "../research-handoff";

import { finalizeReport } from "./finalize-report";
import type { LateFidelityResult } from "./gates-fidelity";
import type {
  AtomStatusReason,
  AtomValidationReport,
  AtomValidationViolation,
  GateResult,
} from "./types";

export type StatusInputs = {
  atom: ContentAtom;
  envelope: AtomBuildEnvelope;
  selfAssessed?: "complete" | "limited" | "insufficient";
  violations: AtomValidationViolation[];
  gateResults: GateResult[];
  framingHitsLength: number;
  directionOk: boolean;
  distinct: LateFidelityResult["distinct"];
  shiftDiffers: boolean;
  categoryFidelityWarn: boolean;
  depthOk: boolean;
  validClaims: LateFidelityResult["validClaims"];
  promiseGate: LateFidelityResult["promiseGate"];
  channelHit: boolean;
};

export function resolveBuildStatusAndFinalize(
  input: StatusInputs
): AtomValidationReport {
  const {
    atom,
    envelope,
    selfAssessed,
    violations,
    gateResults,
    framingHitsLength,
    directionOk,
    distinct,
    shiftDiffers,
    categoryFidelityWarn,
    depthOk,
    validClaims,
    promiseGate,
    channelHit,
  } = input;

  const errors = violations.filter((v) => v.severity === "error");
  let buildStatus: BuildStatus = "complete";
  const statusReasons: AtomStatusReason[] = [];

  if (errors.length > 0) {
    buildStatus = "invalid";
    statusReasons.push({
      source: "violations",
      message: `${errors.length} error-severity violation(s)`,
    });
  } else if (
    selfAssessed === "insufficient" ||
    (validClaims.length === 0 && envelope.evidence.length === 0)
  ) {
    buildStatus = "insufficient";
    if (selfAssessed === "insufficient") {
      statusReasons.push({
        source: "selfAssessed",
        message:
          "The model judged the evidence insufficient to support a full atom",
      });
    }
    if (validClaims.length === 0 && envelope.evidence.length === 0) {
      statusReasons.push({
        source: "claims",
        message: "no valid claims and empty envelope evidence",
      });
    }
  } else if (
    selfAssessed === "limited" ||
    envelope.preflight.status === "limited" ||
    !depthOk ||
    distinct.size < 3 ||
    !shiftDiffers ||
    validClaims.length < 2 ||
    framingHitsLength > 0 ||
    !directionOk ||
    channelHit ||
    promiseGate.unfulfilled
  ) {
    buildStatus = "limited";
    if (selfAssessed === "limited") {
      statusReasons.push({
        source: "selfAssessed",
        message:
          "The model judged its own draft limited for this topic given the evidence",
      });
    }
    if (promiseGate.unfulfilled) {
      statusReasons.push({
        source: "framework_promise",
        ruleId: "framework_promise_unfulfilled",
        message: `Promised ${promiseGate.promised} checks/steps but only ${promiseGate.delivered} were enumerated — research needed before publish`,
      });
    }
    if (envelope.preflight.status === "limited") {
      statusReasons.push({
        source: "preflight",
        ruleId: "preflight",
        message: "evidence preflight status is limited",
      });
    }
    if (!depthOk) {
      statusReasons.push({
        source: "depth",
        path: "kernel",
        message: "kernel depth below floor",
      });
    }
    if (distinct.size < 3) {
      statusReasons.push({
        source: "internal_consistency",
        ruleId: "distinct_fields",
        message: `audience fields distinct count ${distinct.size} < 3`,
      });
    }
    if (!shiftDiffers) {
      statusReasons.push({
        source: "internal_consistency",
        path: "kernel.belief_shift",
        message: "belief_shift.from equals belief_shift.to",
      });
    }
    if (validClaims.length < 2) {
      statusReasons.push({
        source: "claims",
        message: `validClaims ${validClaims.length} < 2`,
      });
    }
    if (framingHitsLength > 0) {
      statusReasons.push({
        source: "claim_like_framing",
        message: `${framingHitsLength} claim-like framing hit(s)`,
      });
    }
    if (!directionOk) {
      statusReasons.push({
        source: "direction_fidelity",
        message: "direction required elements incomplete",
      });
    }
    if (channelHit) {
      statusReasons.push({
        source: "channel_neutrality",
        message: "platform wording detected",
      });
    }
  } else {
    buildStatus = "complete";
  }

  // Application-owned: selfAssessed may only demote, never promote.
  if (buildStatus === "complete" && (!depthOk || validClaims.length < 2)) {
    buildStatus = "limited";
    statusReasons.push({
      source: "application_owned",
      message: "demoted complete→limited (depth or claim count)",
    });
  }
  if (selfAssessed && buildStatus !== "invalid") {
    const rank = { insufficient: 1, limited: 2, complete: 3 } as const;
    const assessed = selfAssessed;
    const computedRank =
      buildStatus === "insufficient"
        ? 1
        : buildStatus === "limited"
          ? 2
          : 3;
    if (rank[assessed] < computedRank) {
      buildStatus = assessed;
      statusReasons.push({
        source: "selfAssessed",
        message: `rank override demoted to ${assessed}`,
      });
    }
  }

  if (categoryFidelityWarn) {
    statusReasons.push({
      source: "category_fidelity",
      ruleId: "category_fidelity",
      message:
        "warn-only: selected category job not clearly fulfilled (v1 calibration)",
    });
  }

  const next: ContentAtom = {
    ...atom,
    buildStatus,
    message_hash: computeMessageHash(atom),
  };

  const craftReport = buildAtomCraftReport(next);
  const researchHandoff = buildSpecialtyResearchHandoff(next, {
    ok: buildStatus !== "invalid",
    valid: buildStatus !== "invalid",
    buildStatus,
    resultingStatus: buildStatus,
    violations,
    gateResults,
    errors: violations.filter((v) => v.severity === "error"),
    warnings: violations.filter((v) => v.severity === "warning"),
    repairableFields: [],
    nonRepairableFailures: [],
    statusReasons,
    atom: next,
  });

  return finalizeReport({
    atom: next,
    buildStatus,
    violations,
    gateResults,
    statusReasons,
    craftReport,
    researchHandoff,
  });
}
