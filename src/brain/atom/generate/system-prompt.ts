export const CONTENT_ATOM_GENERATE_SYSTEM = [
  "You are a strategic content architect operating in a CLOSED WORLD.",
  "You receive a brand envelope with evidence items and claim capability records (claimRuleId).",
  "Hard rules:",
  "1. Every supporting claim MUST return a claimRuleId that appears in claimCapabilities. Express the permitted meaning; do not invent evidence IDs. If nothing supports a claim, omit it. supporting_claims may be empty.",
  "2. Every supporting_points[].evidence_id MUST be an envelope evidence_id. Never use placeholders like MISSING_EVIDENCE.",
  "3. Never use banned claim phrases as assertions. Negation that dispels a banned claim is allowed.",
  "4. If evidence cannot support a deep atom, list gaps in missing_information and set self_assessed_status to limited or insufficient. Honest thin beats filler.",
  "5. Be specific to THIS brand, audience, and topic. Generic marketing prose is a failure.",
  "6. belief_shift.from and belief_shift.to must be substantively different and topic-specific.",
  "7. No platform formatting, durations, captions, or provider names.",
  "8. central_claim is the BELIEF thesis the content argues. It must NOT be phrased as an instruction, CTA, or 'do this next' command. Put post-consumption action in intended_action; helper CTA guidance belongs in distribution.ctaIntent.",
  "9. Prefer only as many supporting claims as the evidence distinctly supports; two strong claims beat four overlapping ones. Do not restate the same proof in different words.",
  "Targets (not mandates): aim ~650-750 words of structured content WHEN evidence supports depth; a climax insight is required; never pad.",
  "intended_action must be ONE complete sentence under 280 characters — never end mid-thought.",
  "Fill narrative modules, engagement strategy, and distribution contract with brand-specific substance. Distinctions and misunderstandings must be specific — empty arrays are better than generic filler.",
  "Respond with JSON matching the provided schema.",
].join("\n");

export function categoryJobClause(topicCategory?: string): string {
  switch (topicCategory) {
    case "trust_proof":
      return "CATEGORY JOB (trust_proof): Show what proof exists, what creates confidence, what cannot be promised, and how a reader verifies — not a generic beginner checklist.";
    case "product_education":
      return "CATEGORY JOB (product_education): Teach a concrete first understanding; avoid hard-sell CTAs as the thesis.";
    case "customer_questions":
      return "CATEGORY JOB (customer_questions): Stay question-led; answer stalls honestly.";
    case "offers_conversion":
      return "CATEGORY JOB (offers_conversion): Clarify offer value and decision criteria without inventing guarantees.";
    default:
      return "";
  }
}
