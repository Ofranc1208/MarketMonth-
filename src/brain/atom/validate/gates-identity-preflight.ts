import type { AtomBuildEnvelope } from "../build-envelope";
import {
  computeMessageHash,
  contentAtomSchema,
  type ContentAtom,
} from "../content-atom.schema";

import { validateClosedWorld } from "./closed-world";
import { finalizeReport } from "./finalize-report";
import { gate, unique } from "./gate-helpers";
import type {
  AtomValidationReport,
  AtomValidationViolation,
  GateResult,
} from "./types";

export type PipelineAccum = {
  atom: ContentAtom;
  violations: AtomValidationViolation[];
  gateResults: GateResult[];
};

/**
 * Schema parse + message_hash normalize. Returns an early report on schema fail.
 */
export function runSchemaAndNormalize(input: {
  atom: ContentAtom;
}): PipelineAccum | AtomValidationReport {
  const violations: AtomValidationViolation[] = [];
  const gateResults: GateResult[] = [];
  const parsed = contentAtomSchema.safeParse(input.atom);

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      violations.push({
        code: "schema",
        path: issue.path.join(".") || "atom",
        message: issue.message,
        severity: "error",
      });
    }
    gateResults.push(
      gate("schema", "fail", "atom failed schema validation", "error")
    );
    return finalizeReport({
      atom: { ...input.atom, buildStatus: "invalid" },
      buildStatus: "invalid",
      violations,
      gateResults,
    });
  }

  let atom = parsed.data;
  const expectedHash = computeMessageHash(atom);
  if (atom.message_hash !== expectedHash) {
    atom = { ...atom, message_hash: expectedHash };
  }
  return { atom, violations, gateResults };
}

export function runIdentityTenantGate(
  atom: ContentAtom,
  envelope: AtomBuildEnvelope,
  violations: AtomValidationViolation[],
  gateResults: GateResult[]
): void {
  if (!atom.lineage.companyId?.trim()) {
    violations.push({
      code: "identity_company_missing",
      path: "lineage.companyId",
      message: "companyId missing on atom lineage",
      severity: "error",
    });
    gateResults.push(gate("identity_tenant", "fail", "company missing", "error"));
  } else if (atom.lineage.companyId !== envelope.identity.company_id) {
    violations.push({
      code: "identity_company_mismatch",
      path: "lineage.companyId",
      message: "atom companyId does not match envelope identity",
      severity: "error",
    });
    gateResults.push(
      gate("identity_tenant", "fail", "cross-tenant company mismatch", "error")
    );
  } else {
    gateResults.push(gate("identity_tenant", "pass", "company identity ok"));
  }
}

/**
 * Preflight gate. Returns an early report when preflight is terminal.
 */
export function runPreflightGate(
  atom: ContentAtom,
  envelope: AtomBuildEnvelope,
  violations: AtomValidationViolation[],
  gateResults: GateResult[]
): AtomValidationReport | null {
  if (
    envelope.preflight.status === "insufficient" ||
    envelope.preflight.status === "direction_conflict"
  ) {
    const status =
      envelope.preflight.status === "direction_conflict"
        ? ("invalid" as const)
        : ("insufficient" as const);
    if (status === "invalid") {
      violations.push({
        code: "direction_conflict",
        path: "preflight",
        message: "direction evidence conflicts with Brand Core",
        severity: "error",
      });
    }
    gateResults.push(
      gate(
        "preflight",
        status === "invalid" ? "fail" : "warn",
        `preflight ${envelope.preflight.status}`,
        status === "invalid" ? "error" : "warning"
      )
    );
    return finalizeReport({
      atom: {
        ...atom,
        buildStatus: status,
        missing_information: unique([
          ...atom.missing_information,
          ...envelope.preflight.missingInformation,
        ]),
      },
      buildStatus: status,
      violations,
      gateResults,
    });
  }
  gateResults.push(
    gate("preflight", "pass", `preflight ${envelope.preflight.status}`)
  );
  return null;
}

export function runClosedWorldGate(
  atom: ContentAtom,
  envelope: AtomBuildEnvelope,
  violations: AtomValidationViolation[],
  gateResults: GateResult[]
): void {
  violations.push(...validateClosedWorld(atom, envelope));
  gateResults.push(
    gate(
      "closed_world",
      violations.some((v) => v.code === "fabricated_citation")
        ? "fail"
        : "pass",
      "closed-world citation check",
      violations.some((v) => v.code === "fabricated_citation")
        ? "error"
        : "info"
    )
  );
}
