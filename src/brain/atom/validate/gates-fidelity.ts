import type { AtomBuildEnvelope } from "../build-envelope";
import { brandInHookFields } from "../brand-placement";
import type { ContentAtom } from "../content-atom.schema";
import { frameworkPromiseUnfulfilled } from "../framework-promise";

import { gate } from "./gate-helpers";
import type { AtomValidationViolation, GateResult } from "./types";
import type { ClaimsFramingResult } from "./gates-claims-framing";

export type EarlyFidelityResult = {
  directionOk: boolean;
  thinEnvelope: boolean;
};

export type LateFidelityResult = {
  distinct: Set<string>;
  shiftDiffers: boolean;
  categoryFidelityWarn: boolean;
  depthOk: boolean;
  validClaims: ContentAtom["claimLedger"]["claims"];
  promiseGate: ReturnType<typeof frameworkPromiseUnfulfilled>;
};

/** Topic / direction / narrative — runs before engagement gates. */
export function runEarlyFidelityGates(
  atom: ContentAtom,
  envelope: AtomBuildEnvelope,
  mod: ClaimsFramingResult["mod"],
  violations: AtomValidationViolation[],
  gateResults: GateResult[]
): EarlyFidelityResult {
  const topicTitle = envelope.topic.masterTitle.toLowerCase();
  const atomTitle = atom.lineage.masterTitle.toLowerCase();
  if (topicTitle && atomTitle && topicTitle !== atomTitle) {
    violations.push({
      code: "topic_fidelity",
      path: "lineage.masterTitle",
      message: "atom masterTitle drifted from frozen topic",
      severity: "warning",
    });
    gateResults.push(gate("topic_fidelity", "warn", "title drift", "warning"));
  } else {
    gateResults.push(gate("topic_fidelity", "pass", "topic title matches"));
  }

  const angle = atom.lineage.angle;
  const required = envelope.direction.requiredElements;
  let directionOk = true;
  if (required.includes("audience_problem") && !atom.kernel.audience_problem.trim()) {
    directionOk = false;
  }
  if (
    angle === "problem_solution" &&
    (!atom.kernel.why_problem_exists.trim() ||
      !atom.kernel.resolution.trim() ||
      !atom.kernel.core_tension.trim())
  ) {
    directionOk = false;
  }
  if (
    angle === "faq" &&
    !(mod?.keyQuestion?.trim() || atom.kernel.hook_strategy.planted_question.trim())
  ) {
    directionOk = false;
  }
  if (!directionOk) {
    violations.push({
      code: "direction_fidelity",
      path: "kernel",
      message: `atom body missing required elements for angle ${angle}`,
      severity: "warning",
    });
  }
  gateResults.push(
    gate(
      "direction_fidelity",
      directionOk ? "pass" : "warn",
      directionOk ? "direction elements present" : "direction elements incomplete",
      directionOk ? "info" : "warning"
    )
  );

  const spine = mod?.canonicalNarrativeSpine;
  const narrativeComplete = Boolean(
    spine &&
      spine.setup.trim() &&
      spine.problem.trim() &&
      spine.resolution.trim()
  );
  const thinEnvelope = envelope.evidence.length < 2;
  if (!narrativeComplete && !thinEnvelope) {
    violations.push({
      code: "narrative_incomplete",
      path: "narrativeModules",
      message: "canonicalNarrativeSpine incomplete",
      severity: "warning",
    });
  }
  gateResults.push(
    gate(
      "narrative_completeness",
      narrativeComplete || thinEnvelope ? "pass" : "warn",
      narrativeComplete ? "narrative spine populated" : "narrative incomplete",
      narrativeComplete || thinEnvelope ? "info" : "warning"
    )
  );

  return { directionOk, thinEnvelope };
}

/** Internal consistency / category / depth / framework / brand — after channel gates. */
export function runLateFidelityGates(
  atom: ContentAtom,
  envelope: AtomBuildEnvelope,
  violations: AtomValidationViolation[],
  gateResults: GateResult[]
): LateFidelityResult {
  const shiftDiffers =
    atom.kernel.belief_shift.from.trim().toLowerCase() !==
    atom.kernel.belief_shift.to.trim().toLowerCase();
  const distinct = new Set([
    atom.kernel.audience_state.trim(),
    atom.kernel.audience_problem.trim(),
    atom.kernel.core_tension.trim(),
  ]);
  gateResults.push(
    gate(
      "internal_consistency",
      shiftDiffers && distinct.size >= 3 ? "pass" : "warn",
      !shiftDiffers
        ? "belief shift collapsed"
        : distinct.size >= 3
          ? "belief shift differs; audience fields distinct"
          : "audience_state/problem/tension not sufficiently distinct",
      shiftDiffers && distinct.size >= 3 ? "info" : "warning"
    )
  );

  const topicCategory = envelope.topic.topicCategory;
  let categoryFidelityWarn = false;
  if (topicCategory === "trust_proof") {
    const blob = [
      atom.kernel.central_claim.canonical_wording,
      atom.kernel.resolution,
      atom.kernel.payoff,
      atom.kernel.audience_problem,
    ]
      .join(" ")
      .toLowerCase();
    const hasProofSignals =
      /\b(proof|verif|evidence|licens|flat-?rate|credential|transparent|guarantee|claim)\b/i.test(
        blob
      );
    const beginnerOnly =
      /\b(first step|beginner|getting started|new to)\b/i.test(blob) &&
      !hasProofSignals;
    if (beginnerOnly || !hasProofSignals) {
      categoryFidelityWarn = true;
      violations.push({
        code: "category_fidelity",
        path: "lineage.topicCategory",
        message:
          "Selected trust_proof job but atom reads as generic beginner/checklist without proof/verify signals",
        severity: "warning",
      });
    }
  }
  gateResults.push(
    gate(
      "category_fidelity",
      !topicCategory ? "skip" : categoryFidelityWarn ? "warn" : "pass",
      !topicCategory
        ? "no topicCategory on envelope"
        : categoryFidelityWarn
          ? "category job mismatch (warn-only v1)"
          : `aligned with ${topicCategory}`,
      categoryFidelityWarn ? "warning" : "info"
    )
  );

  const depthOk =
    atom.kernel.why_problem_exists.trim().length >= 40 &&
    atom.kernel.core_tension.trim().length >= 40 &&
    atom.kernel.central_claim.canonical_wording.trim().length >= 20;

  const validClaims = atom.claimLedger.claims.filter((c) =>
    c.evidenceIds.some((id) =>
      envelope.evidence.some((e) => e.evidence_id === id)
    )
  );

  gateResults.push(
    gate(
      "strategic_completeness",
      depthOk ? "pass" : "warn",
      depthOk ? "kernel depth ok" : "kernel depth thin",
      depthOk ? "info" : "warning"
    )
  );

  const promiseGate = frameworkPromiseUnfulfilled(atom);
  if (promiseGate.unfulfilled) {
    violations.push({
      code: "framework_promise_unfulfilled",
      path: "narrativeModules.framework",
      message: `promised ${promiseGate.promised} checks/steps but delivered ${promiseGate.delivered}`,
      severity: "warning",
    });
    gateResults.push(
      gate(
        "framework_promise",
        "fail",
        `promised ${promiseGate.promised}, delivered ${promiseGate.delivered}`,
        "warning",
        "narrativeModules"
      )
    );
  } else if (promiseGate.promised > 0) {
    gateResults.push(
      gate(
        "framework_promise",
        "pass",
        `promised ${promiseGate.promised} matched by ${promiseGate.delivered} items`,
        "info"
      )
    );
  }

  const brandHook = brandInHookFields({ atom, envelope });
  if (brandHook.hit) {
    violations.push({
      code: "brand_in_hook",
      path: brandHook.paths[0] ?? "kernel.hook_strategy",
      message: `brand appears in educational hook fields: ${brandHook.paths.join(", ")}`,
      severity: "warning",
    });
    gateResults.push(
      gate(
        "brand_placement",
        "warn",
        "brand in hook fields for educational category",
        "warning"
      )
    );
  }

  return {
    distinct,
    shiftDiffers,
    categoryFidelityWarn,
    depthOk,
    validClaims,
    promiseGate,
  };
}
