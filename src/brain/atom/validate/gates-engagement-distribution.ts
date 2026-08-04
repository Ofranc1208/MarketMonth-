import type { ContentAtom } from "../content-atom.schema";

import { narrativeAssertedTexts } from "./asserted-surfaces";
import { gate, PLATFORM_WORDS } from "./gate-helpers";
import type { AtomValidationViolation, GateResult } from "./types";
import type { ClaimsFramingResult } from "./gates-claims-framing";

export type EngagementDistributionResult = {
  channelHit: boolean;
};

export function runEngagementDistributionGates(
  atom: ContentAtom,
  strat: ClaimsFramingResult["strat"],
  thinEnvelope: boolean,
  violations: AtomValidationViolation[],
  gateResults: GateResult[]
): EngagementDistributionResult {
  // Engagement integrity
  const engOk =
    !strat ||
    (!strat.internalAudienceTrigger.trim() && thinEnvelope) ||
    (Boolean(strat.internalAudienceTrigger.trim()) &&
      Boolean(strat.contentPayoff.expectedValue.trim()));
  if (strat && !engOk && !thinEnvelope) {
    violations.push({
      code: "engagement_integrity",
      path: "engagementBlueprint.strategy",
      message: "engagement strategy missing trigger or payoff",
      severity: "warning",
    });
  }
  gateResults.push(
    gate(
      "engagement_integrity",
      engOk ? "pass" : "warn",
      engOk ? "engagement ok" : "engagement incomplete",
      engOk ? "info" : "warning"
    )
  );

  // Distribution readiness
  const dist = atom.distributionContract;
  const distOk =
    thinEnvelope ||
    (dist.requiredInvariants.length > 0 &&
      dist.adaptableElements.length > 0 &&
      dist.mustNotImply.length > 0);
  if (!distOk) {
    violations.push({
      code: "distribution_readiness",
      path: "distributionContract",
      message: "distribution contract missing invariants/adaptable/mustNotImply",
      severity: "warning",
    });
  }
  gateResults.push(
    gate(
      "distribution_readiness",
      distOk ? "pass" : "warn",
      distOk ? "distribution ready" : "distribution incomplete",
      distOk ? "info" : "warning"
    )
  );

  // Channel neutrality
  const channelText = [
    atom.kernel.central_claim.canonical_wording,
    atom.kernel.payoff,
    ...narrativeAssertedTexts(atom),
  ].join(" ");
  const channelHit = PLATFORM_WORDS.test(channelText);
  if (channelHit) {
    violations.push({
      code: "channel_neutrality",
      path: "atom",
      message: "platform words / caption formatting found in atom content",
      severity: "warning",
    });
  }
  gateResults.push(
    gate(
      "channel_neutrality",
      channelHit ? "fail" : "pass",
      channelHit ? "platform wording detected" : "channel-neutral",
      channelHit ? "warning" : "info"
    )
  );

  return { channelHit };
}
