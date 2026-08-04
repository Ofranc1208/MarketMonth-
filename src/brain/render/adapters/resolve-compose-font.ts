import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

export type ResolvedComposeFont = {
  /** ASS Fontname */
  family: string;
  /**
   * Relative fonts directory for FFmpeg `subtitles=…:fontsdir=…`
   * (relative to the compose workdir — avoids Windows drive-colon escaping).
   */
  fontsDirRelative: string | null;
};

/** Repo-vendored brand display face (OFL) — preferred over OS stand-ins. */
export const REPO_COMPOSE_FONT_RELATIVE =
  "assets/fonts/BricolageGrotesque-Bold.ttf";
/**
 * ASS Fontname for the vendored face — must match nameID 1 (libass fontsdir).
 * nameID 16 is "Bricolage Grotesque" but fontsdir select falls back to Arial
 * unless Fontname uses this full nameID 1 string.
 */
export const REPO_COMPOSE_FONT_FAMILY =
  "Bricolage Grotesque 96pt ExtraBold";

type FontCandidate = {
  family: string;
  /** Absolute paths to try (Bold preferred). */
  files: string[];
};

function repoFontCandidate(): FontCandidate {
  return {
    family: REPO_COMPOSE_FONT_FAMILY,
    files: [path.join(process.cwd(), REPO_COMPOSE_FONT_RELATIVE)],
  };
}

function windowsFontCandidates(): FontCandidate[] {
  const root = path.join("C:", "Windows", "Fonts");
  return [
    {
      family: "Segoe UI",
      files: [
        path.join(root, "segoeuib.ttf"),
        path.join(root, "seguisb.ttf"),
        path.join(root, "segoeui.ttf"),
      ],
    },
    {
      family: "Arial",
      files: [
        path.join(root, "arialbd.ttf"),
        path.join(root, "arial.ttf"),
      ],
    },
  ];
}

function linuxFontCandidates(): FontCandidate[] {
  return [
    {
      family: "DejaVu Sans",
      files: [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
      ],
    },
    {
      family: "Arial",
      files: [
        "/usr/share/fonts/truetype/msttcorefonts/Arial_Bold.ttf",
        "/usr/share/fonts/truetype/msttcorefonts/Arial.ttf",
      ],
    },
  ];
}

/**
 * Stage the brand display font into the compose workdir and return ASS Fontname.
 *
 * Prefers repo-vendored Bricolage Grotesque (matches Studio DOM `--font-heading`),
 * then OS Segoe UI / Arial / DejaVu. Override with MM_COMPOSE_FONT_FILE
 * (+ optional MM_COMPOSE_FONT_FAMILY).
 */
export function stageComposeFont(workRoot: string): ResolvedComposeFont {
  const stagedDir = path.join(workRoot, "fonts");
  mkdirSync(stagedDir, { recursive: true });

  const envFile = process.env.MM_COMPOSE_FONT_FILE?.trim();
  const envFamily = process.env.MM_COMPOSE_FONT_FAMILY?.trim();
  if (envFile && existsSync(envFile)) {
    const dest = path.join(stagedDir, path.basename(envFile));
    copyFileSync(envFile, dest);
    return {
      family: envFamily || "ComposeSans",
      fontsDirRelative: "fonts",
    };
  }

  const candidates = [
    repoFontCandidate(),
    ...windowsFontCandidates(),
    ...linuxFontCandidates(),
  ];

  for (const candidate of candidates) {
    for (const file of candidate.files) {
      if (!existsSync(file)) continue;
      const dest = path.join(stagedDir, path.basename(file));
      copyFileSync(file, dest);
      return {
        family: envFamily || candidate.family,
        fontsDirRelative: "fonts",
      };
    }
  }

  // No local file staged — ASS still names Arial; libass/fontconfig may resolve.
  return {
    family: envFamily || "Arial",
    fontsDirRelative: null,
  };
}
