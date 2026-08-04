import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { pipelineTrace } from "@/brain/debug/pipeline-trace";

export type FfmpegPathSource = "env" | "ffmpeg-static" | "path";

export type FfmpegPathCandidate = {
  source: FfmpegPathSource;
  resolvedPath: string | null;
  existsOnDisk: boolean;
  platform: NodeJS.Platform;
  cwd: string;
};

export type ResolveFfmpegPathResult =
  | {
      ok: true;
      path: string;
      source: FfmpegPathSource;
      candidates: FfmpegPathCandidate[];
    }
  | { ok: false; error: string; candidates: FfmpegPathCandidate[] };

function candidateBase(
  source: FfmpegPathSource,
  resolvedPath: string | null
): FfmpegPathCandidate {
  return {
    source,
    resolvedPath,
    existsOnDisk: Boolean(resolvedPath && existsSync(resolvedPath)),
    platform: process.platform,
    cwd: process.cwd(),
  };
}

function formatCandidates(candidates: FfmpegPathCandidate[]): string {
  return candidates
    .map(
      (c) =>
        `[${c.source}] path=${c.resolvedPath ?? "(none)"} exists=${c.existsOnDisk}`
    )
    .join("; ");
}

function ffmpegBinaryFileName(): string {
  return process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
}

/**
 * Locate the ffmpeg-static binary. Turbopack/webpack can break bare
 * `require("ffmpeg-static")`, so also try createRequire(cwd) and a direct
 * node_modules path under process.cwd().
 */
export function resolveFfmpegStaticPath(): string | null {
  const binaryName = ffmpegBinaryFileName();
  const probed: string[] = [];

  const pushIfString = (value: unknown) => {
    if (typeof value === "string" && value.trim()) {
      probed.push(path.resolve(value.trim()));
    }
  };

  try {
    const requireFromCwd = createRequire(
      path.join(process.cwd(), "package.json")
    );
    pushIfString(requireFromCwd("ffmpeg-static"));
  } catch {
    /* package unresolved from cwd */
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    pushIfString(require("ffmpeg-static"));
  } catch {
    /* package missing / bundler stub */
  }

  probed.push(
    path.join(process.cwd(), "node_modules", "ffmpeg-static", binaryName)
  );

  for (const candidate of probed) {
    if (existsSync(candidate)) return candidate;
  }

  // Prefer a concrete path in diagnostics even when missing on disk.
  return probed[0] ?? null;
}

/** Locate `ffmpeg` on PATH without spawning (PATH / PATHEXT walk). */
export function findFfmpegOnSystemPath(
  pathEnv: string | undefined = process.env.PATH ?? process.env.Path
): string | null {
  if (!pathEnv?.trim()) return null;

  const sep = process.platform === "win32" ? ";" : ":";
  const dirs = pathEnv.split(sep).filter(Boolean);
  const baseNames =
    process.platform === "win32" ? ["ffmpeg.exe", "ffmpeg"] : ["ffmpeg"];

  const pathExt =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT")
          .split(";")
          .filter(Boolean)
          .map((e) => e.toLowerCase())
      : [""];

  for (const dir of dirs) {
    for (const base of baseNames) {
      const candidates =
        process.platform === "win32" && !path.extname(base)
          ? pathExt.map((ext) => path.join(dir, base + ext))
          : [path.join(dir, base)];
      for (const candidate of candidates) {
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}

/**
 * Deterministic FFmpeg executable resolution for local compose / preflight.
 * Order: MM_FFMPEG_PATH → ffmpeg-static package binary → system PATH.
 * A missing env path does not block later candidates. All candidates are
 * inspected for diagnostics even when an earlier one wins.
 *
 * Diagnostic labels in errors:
 * - [env] = MM_FFMPEG_PATH in .env.local
 * - [ffmpeg-static] = npm package binary under node_modules
 * - [path] = ffmpeg.exe found on the OS PATH
 */
function normalizeEnvFfmpegPath(raw: string | undefined): string | null {
  const trimmed = raw?.trim() || null;
  if (!trimmed) return null;
  // Dotenv interprets `\n` in Windows backslash paths, so
  // `...\node_modules\...` becomes `...` + newline + `ode_modules\...`.
  const repaired = trimmed
    .replace(/\r?\node_modules/gi, "node_modules")
    .replace(/\r?\n/g, "");
  return path.resolve(repaired);
}

export function resolveFfmpegPath(): ResolveFfmpegPathResult {
  const fromEnv = normalizeEnvFfmpegPath(process.env.MM_FFMPEG_PATH);
  const staticPath = resolveFfmpegStaticPath();
  const pathResolved = findFfmpegOnSystemPath();

  const candidates: FfmpegPathCandidate[] = [
    candidateBase("env", fromEnv),
    candidateBase("ffmpeg-static", staticPath),
    candidateBase("path", pathResolved),
  ];

  for (const c of candidates) {
    if (c.existsOnDisk && c.resolvedPath) {
      // Lengths/IDs only — never log the resolved binary path.
      pipelineTrace("short.ffmpeg.resolve", {
        ok: true,
        source: c.source,
        candidateCount: candidates.length,
        selectedExists: true,
      });
      return {
        ok: true,
        path: c.resolvedPath,
        source: c.source,
        candidates,
      };
    }
  }

  const detail = formatCandidates(candidates);
  pipelineTrace(
    "short.ffmpeg.resolve",
    {
      ok: false,
      candidateCount: candidates.length,
      selectedExists: false,
    },
    "fail"
  );
  return {
    ok: false,
    error: `FFmpeg executable not found (platform=${process.platform} cwd=${process.cwd()}). Tried: ${detail}. Set a valid MM_FFMPEG_PATH (absolute path to ffmpeg.exe), restore ffmpeg-static (npm rebuild ffmpeg-static), or install ffmpeg on PATH.`,
    candidates,
  };
}
