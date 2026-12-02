/**
 * Client-safe title-layout interpretation for Short scene composition + Studio DOM.
 * Pure parsing only — no React/CSS/FFmpeg.
 */

/** Canonical bottom disclaimer for Short OST (preview + ASS). */
export const OST_DISCLAIMER_CANONICAL =
  "For entertainment and educational purposes only.";

const DISCLAIMER_LINE_RE =
  /educational\s+(?:purposes\s+)?only|entertainment\s+and\s+educational|not\s+medical\s+advice/i;
const DISCLAIMER_TAIL_RE =
  /(?:^|[\n.]\s*)((?:For\s+)?(?:entertainment\s+and\s+)?educational(?:\s+purposes)?\s+only[^\n]*|Educational\s+only[^\n]*)$/i;
const SUPPORT_TAIL_RE =
  /(?:^|\s)(Especially\s+before\s+bed\.?)\s*$/i;
const MAGNESIUM_HOOK_RE =
  /why\s+is[\s\S]*magnesium[\s\S]*attracting[\s\S]*attention/i;

export function normalizeDisclaimer(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  if (DISCLAIMER_LINE_RE.test(raw)) return OST_DISCLAIMER_CANONICAL;
  return raw.trim();
}

export type OnScreenTextLayout = {
  title: string;
  /** Title split on explicit newlines for ASS / overlay parity. */
  titleLines: string[];
  /** 0 = Headline 1, 1 = Headline 2. Present when ostHeadlines is the title SoT. */
  titleLineHeadlineIndex?: number[];
  support: string | null;
  /** Support split into display lines (e.g. Especially / before bed.). */
  supportLines: string[];
  disclaimer: string | null;
  /** Line that receives full-line accent color (e.g. magnesium). */
  accentLine: string | null;
  /** @deprecated Word-level accent — use accentLine for renderers. */
  accentWord: string | null;
  sceneLabel: string;
  roleBadge: string;
  /** Default true — Scene N + role chips in preview and MP4. */
  showSceneBadge: boolean;
};

function peelDisclaimerAndSupport(text: string): {
  title: string;
  support: string | null;
  disclaimer: string | null;
} {
  let rest = text.trim();
  let disclaimer: string | null = null;
  let support: string | null = null;

  const disclaimerMatch = rest.match(DISCLAIMER_TAIL_RE);
  if (disclaimerMatch?.[1] && DISCLAIMER_LINE_RE.test(disclaimerMatch[1])) {
    disclaimer = OST_DISCLAIMER_CANONICAL;
    rest = rest.slice(0, disclaimerMatch.index).replace(/[\s.]+$/, "").trimEnd();
    if (rest && !/[?!.]$/.test(rest) && /attention$/i.test(rest)) {
      rest = `${rest}?`;
    }
  }

  if (SUPPORT_TAIL_RE.test(rest.replace(/\s+/g, " ").trim())) {
    support = "Especially before bed.";
    rest = rest.replace(/\s*Especially\s+before\s+bed\.?\s*$/i, "").trimEnd();
  }

  return {
    title: rest.trim(),
    support,
    disclaimer,
  };
}

/** Shared accent heuristic — whole-line accent when line equals magnesium. */
export function accentWordFromTitle(title: string): string | null {
  const accentMatch = title.match(/\b(magnesium)\b/i);
  return accentMatch?.[1] ?? null;
}

export function resolveSceneRoleBadge(
  order: number,
  explicit?: string | null
): string {
  const trimmed = explicit?.trim();
  if (trimmed) return trimmed.toLowerCase();
  const defaults = ["hook", "context", "claim", "proof", "payoff"] as const;
  return defaults[order] ?? "scene";
}

/** Force reference headline into four lines when content matches the hook. */
export function normalizeTitleLines(
  title: string,
  rawLines: string[]
): string[] {
  const joined = rawLines.join(" ").replace(/\s+/g, " ").trim();
  if (
    MAGNESIUM_HOOK_RE.test(title) ||
    MAGNESIUM_HOOK_RE.test(joined)
  ) {
    return ["Why is", "magnesium", "attracting", "attention?"];
  }
  if (
    rawLines.length === 3 &&
    /attracting\s+attention\?/i.test(rawLines[2] ?? "")
  ) {
    return [rawLines[0]!, rawLines[1]!, "attracting", "attention?"];
  }
  return rawLines.map((l) => l.trim()).filter(Boolean);
}

/** Normalize support to display lines — magnesium hook stays one line. */
export function normalizeSupportLines(support: string | null): string[] {
  if (!support?.trim()) return [];
  const flat = support.replace(/\s+/g, " ").trim();
  if (/especially\s+before\s+bed\.?/i.test(flat)) {
    return ["Especially before bed."];
  }
  if (support.includes("\n")) {
    return support
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  }
  return [support.trim()];
}

/** Blank-line blocks → title / optional supporting / optional disclaimer. */
export function splitOnScreenTextBlocks(raw: string): {
  title: string;
  support: string | null;
  disclaimer: string | null;
} {
  const parts = raw
    .trim()
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return { title: "", support: null, disclaimer: null };
  }

  if (parts.length >= 2) {
    const title = parts[0]!;
    let support: string | null = parts[1] ?? null;
    let disclaimer: string | null = parts[2] ?? null;

    if (!disclaimer && support && DISCLAIMER_LINE_RE.test(support)) {
      disclaimer = OST_DISCLAIMER_CANONICAL;
      support = null;
    }
    if (
      !disclaimer &&
      parts.length >= 3 &&
      DISCLAIMER_LINE_RE.test(parts[parts.length - 1]!)
    ) {
      disclaimer = OST_DISCLAIMER_CANONICAL;
      support = parts.length === 3 ? parts[1]! : parts.slice(1, -1).join("\n\n");
    }

    if (!disclaimer || !support) {
      const peeled = peelDisclaimerAndSupport(
        [title, support, disclaimer].filter(Boolean).join("\n\n")
      );
      return {
        title: peeled.title || title,
        support: peeled.support ?? support,
        disclaimer: normalizeDisclaimer(peeled.disclaimer ?? disclaimer),
      };
    }

    if (support && /especially\s+before\s+bed/i.test(support.replace(/\s+/g, " "))) {
      support = "Especially before bed.";
    }

    return {
      title,
      support,
      disclaimer: normalizeDisclaimer(disclaimer),
    };
  }

  return peelDisclaimerAndSupport(parts[0]!);
}

/**
 * Build composition title overlay from durable onScreenText.
 * Badges off by default (product frame); opt in with showSceneBadge: true.
 */
export function buildOnScreenTextLayout(input: {
  onScreenText: string;
  sceneOrder: number;
  /** Opt-in only — Scene/role chips omitted from preview + MP4 unless true. */
  showSceneBadge?: boolean;
  sceneLabel?: string | null;
  roleBadge?: string | null;
  /** When present with text, headlines are the title SoT (skip magnesium rewrite). */
  ostHeadlines?: readonly { text?: string | null }[] | null;
}): OnScreenTextLayout {
  const blocks = splitOnScreenTextBlocks(input.onScreenText ?? "");
  const showSceneBadge = input.showSceneBadge === true;
  const explicitLabel = input.sceneLabel?.trim() ?? "";
  const roleBadge = resolveSceneRoleBadge(input.sceneOrder, input.roleBadge);
  const h1Text = (input.ostHeadlines?.[0]?.text ?? "").trim();
  const h2Text = (input.ostHeadlines?.[1]?.text ?? "").trim();
  const headlinesActive = Boolean(h1Text || h2Text);

  if (headlinesActive) {
    const h1Lines = h1Text
      ? h1Text.split("\n").map((line) => line.trim()).filter(Boolean)
      : [];
    const h2Lines = h2Text
      ? h2Text.split("\n").map((line) => line.trim()).filter(Boolean)
      : [];
    const titleLines = [...h1Lines, ...h2Lines];
    const title = titleLines.join("\n");
    const supportLines = normalizeSupportLines(blocks.support);
    const accentLine =
      titleLines.find((line) => line.trim().toLowerCase() === "magnesium") ??
      null;
    return {
      title,
      titleLines,
      titleLineHeadlineIndex: [
        ...h1Lines.map(() => 0),
        ...h2Lines.map(() => 1),
      ],
      support: blocks.support,
      supportLines,
      disclaimer: normalizeDisclaimer(blocks.disclaimer),
      accentLine,
      accentWord: accentLine ?? accentWordFromTitle(title),
      showSceneBadge,
      sceneLabel: showSceneBadge
        ? explicitLabel || `Scene ${input.sceneOrder + 1}`
        : "",
      roleBadge,
    };
  }

  const rawTitleLines = blocks.title
    ? blocks.title.split("\n").map((l) => l.trimEnd())
    : [];
  const titleLines = normalizeTitleLines(blocks.title, rawTitleLines);
  const supportLines = normalizeSupportLines(blocks.support);
  const accentLine =
    titleLines.find((l) => l.trim().toLowerCase() === "magnesium") ?? null;

  return {
    title: blocks.title,
    titleLines,
    support: blocks.support,
    supportLines,
    disclaimer: normalizeDisclaimer(blocks.disclaimer),
    accentLine,
    accentWord: accentLine ?? accentWordFromTitle(blocks.title),
    showSceneBadge,
    sceneLabel: showSceneBadge
      ? explicitLabel || `Scene ${input.sceneOrder + 1}`
      : "",
    roleBadge,
  };
}
