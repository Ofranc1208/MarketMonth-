import type { AtomCraftReport } from "../craft-score";
import type { ContentAtom, BuildStatus } from "../content-atom.schema";
import type { SpecialtyResearchHandoff } from "../research-handoff";

import { REPAIRABLE } from "./gate-helpers";
import type {
  AtomStatusReason,
  AtomValidationReport,
  AtomValidationViolation,
  GateResult,
} from "./types";

export function finalizeReport(input: {
  atom: ContentAtom;
  buildStatus: BuildStatus;
  violations: AtomValidationViolation[];
  gateResults: GateResult[];
  statusReasons?: AtomStatusReason[];
  craftReport?: AtomCraftReport;
  researchHandoff?: SpecialtyResearchHandoff | null;
}): AtomValidationReport {
  const errors = input.violations.filter((v) => v.severity === "error");
  const warnings = input.violations.filter((v) => v.severity === "warning");
  const repairableFields = [
    ...new Set(
      input.violations
        .map((v) => v.path.split("[")[0]!)
        .filter(
          (p) =>
            REPAIRABLE.has(p) ||
            p.startsWith("claimLedger") ||
            p.startsWith("kernel.supporting_proof")
        )
    ),
  ];
  const nonRepairableFailures = errors
    .filter((v) => !repairableFields.some((p) => v.path.startsWith(p)))
    .map((v) => v.code);

  const ok = input.buildStatus !== "invalid";
  return {
    ok,
    valid: ok,
    buildStatus: input.buildStatus,
    resultingStatus: input.buildStatus,
    violations: input.violations,
    gateResults: input.gateResults,
    errors,
    warnings,
    repairableFields,
    nonRepairableFailures,
    statusReasons: input.statusReasons ?? [],
    craftReport: input.craftReport,
    researchHandoff: input.researchHandoff ?? null,
    atom: input.atom,
  };
}
