import type { GateResult } from "./types";

export const TEMPLATE_ECHOES = [
  "i need more disconnected content ideas",
  "one clear idea can power a coherent content system",
];

// Avoid bare "short" — it false-positives on ordinary English ("a short proof").
export const PLATFORM_WORDS =
  /\b(youtube|tiktok|instagram|youtube\s*shorts?|tiktoks?|reels?|caption|hashtag|#\w+|seconds?\s+long|\d{1,3}\s*sec(?:ond)?s?\b)\b/i;

export const REPAIRABLE = new Set([
  "claimLedger",
  "kernel.supporting_proof",
  "missing_information",
  "kernel.belief_shift.from",
  "kernel.belief_shift.to",
]);

export function gate(
  gateId: string,
  outcome: GateResult["outcome"],
  message: string,
  severity: GateResult["severity"] = "info",
  path?: string
): GateResult {
  return { gateId, outcome, message, severity, path };
}

export function unique(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))];
}
