import { spawn } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { pipelineTrace } from "@/brain/debug/pipeline-trace";

import type {
  ComposeSceneVideoRequest,
  ComposeSceneVideoResult,
} from "../compose-scene-video.types";

import { parseFfmpegDurationSeconds } from "../media-preflight/parse-ffmpeg-stderr";

import { resolveOstAnimationPreset } from "@/brain/content-studio/on-screen-text-layout-metrics";

import { buildTitleAssOverlay } from "./build-title-ass";
import {
  downloadMediaUrlToFile,
  resolveManagedMediaPath,
} from "./download-media-url";
import { stageComposeFont } from "./resolve-compose-font";
import { resolveFfmpegPath } from "./resolve-ffmpeg-path";

export { parseFfmpegDurationSeconds };

const FFMPEG_TIMEOUT_MS = 180_000;

function runFfmpeg(
  ffmpegPath: string,
  args: string[],
  cwd: string
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, {
      cwd,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`FFmpeg timed out after ${FFMPEG_TIMEOUT_MS}ms`));
    }, FFMPEG_TIMEOUT_MS);
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      const tail = stderr.slice(-4_000);
      reject(
        new Error(
          `FFmpeg exited with code ${code ?? "unknown"}${tail ? `: ${tail}` : ""}`
        )
      );
    });
  });
}

async function probeDurationSeconds(
  ffmpegPath: string,
  mediaPath: string,
  cwd: string
): Promise<number | null> {
  return new Promise((resolveProbe) => {
    const child = spawn(ffmpegPath, ["-i", mediaPath], {
      cwd,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolveProbe(parseFfmpegDurationSeconds(stderr));
    }, 15_000);
    child.stderr.on("data", (c: Buffer) => {
      stderr += c.toString("utf8");
    });
    child.on("close", () => {
      clearTimeout(timer);
      resolveProbe(parseFfmpegDurationSeconds(stderr));
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolveProbe(null);
    });
  });
}

/**
 * Compose still or motion visual + ASS title + voice into H.264/AAC 9:16 MP4.
 */
export async function ffmpegComposeSceneVideo(
  request: ComposeSceneVideoRequest
): Promise<Extract<ComposeSceneVideoResult, { status: "generated" }>> {
  const resolved = resolveFfmpegPath();
  if (!resolved.ok) {
    throw new Error(resolved.error);
  }

  const width = request.output.width;
  const height = request.output.height;
  const fps = request.output.fps;
  const duration = request.durationSeconds;
  if (!(duration > 0)) {
    throw new Error("durationSeconds must be positive");
  }

  const workRoot = mkdtempSync(path.join(tmpdir(), "mm-compose-"));
  const visualName =
    request.visual.kind === "motion" ? "motion.bin" : "still.bin";
  const audioName = "voice.bin";
  const assName = "title.ass";
  const outName = "out.mp4";
  const visualPath = path.join(workRoot, visualName);
  const audioPath = path.join(workRoot, audioName);
  const assPath = path.join(workRoot, assName);
  const outPath = path.join(workRoot, outName);

  try {
    mkdirSync(workRoot, { recursive: true });
    const managedVisual = resolveManagedMediaPath(request.visual.url);
    const managedAudio = resolveManagedMediaPath(request.audioUrl);
    const resolvedVisualPath = managedVisual ?? visualPath;
    const resolvedAudioPath = managedAudio ?? audioPath;
    if (!managedVisual) {
      await downloadMediaUrlToFile(request.visual.url, visualPath, "visual");
    }
    if (!managedAudio) {
      await downloadMediaUrlToFile(request.audioUrl, audioPath, "audio");
    }

    const stagedFont = stageComposeFont(workRoot);
    const animationPreset = resolveOstAnimationPreset();
    const ass = buildTitleAssOverlay({
      overlay: request.titleOverlay,
      durationSeconds: duration,
      width,
      height,
      fontFamily: stagedFont.family,
      animationPreset,
    });
    // No on-screen text → no ASS events. libass cannot open a zero-byte script
    // (`Unable to open title.ass` → AVERROR_INVALIDDATA), so drop the filter.
    const hasOverlay = ass.trim().length > 0;
    if (hasOverlay) {
      writeFileSync(assPath, ass, "utf8");
    }

    const subtitlesFilter = !hasOverlay
      ? null
      : stagedFont.fontsDirRelative
        ? `subtitles=${assName}:fontsdir=${stagedFont.fontsDirRelative}`
        : `subtitles=${assName}`;

    let args: string[];

    if (request.visual.kind === "still") {
      const vf = [
        `scale=${width}:${height}:force_original_aspect_ratio=increase`,
        `crop=${width}:${height}`,
        "setsar=1",
        subtitlesFilter,
      ]
        .filter(Boolean)
        .join(",");
      args = [
        "-nostdin",
        "-y",
        "-framerate",
        String(fps),
        "-loop",
        "1",
        "-t",
        String(duration),
        "-i",
        resolvedVisualPath,
        "-i",
        resolvedAudioPath,
        "-vf",
        vf,
        "-af",
        "asetpts=PTS-STARTPTS",
        "-c:v",
        "libx264",
        "-tune",
        "stillimage",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-t",
        String(duration),
        "-shortest",
        "-movflags",
        "+faststart",
        outName,
      ];
    } else {
      // Probe failure → skip tpad (rely on -t) rather than padding against 0.
      const probedMotionDur = await probeDurationSeconds(
        resolved.path,
        resolvedVisualPath,
        workRoot
      );
      const pad =
        probedMotionDur != null && probedMotionDur > 0
          ? Math.max(0, duration - probedMotionDur)
          : 0;
      const padFilter =
        pad > 0.01
          ? `tpad=stop_mode=clone:stop_duration=${pad.toFixed(3)}`
          : null;
      pipelineTrace("short.compose.hold", {
        motionDuration: probedMotionDur,
        voiceDuration: duration,
        padSeconds: pad,
        holdApplied: Boolean(padFilter),
        probeFailed: probedMotionDur == null,
      });
      // Reset PTS on both streams so picture + VO share t=0 (CDN inputs may
      // carry non-zero start timestamps). Pad short motion to voice length.
      const videoChain = [
        `[0:v]setpts=PTS-STARTPTS`,
        `scale=${width}:${height}:force_original_aspect_ratio=increase`,
        `crop=${width}:${height}`,
        "setsar=1",
        padFilter,
        subtitlesFilter,
      ]
        .filter(Boolean)
        .join(",")
        .concat("[v]");
      const audioChain = `[1:a]asetpts=PTS-STARTPTS[a]`;
      const fc = `${videoChain};${audioChain}`;
      args = [
        "-nostdin",
        "-y",
        "-i",
        resolvedVisualPath,
        "-i",
        resolvedAudioPath,
        "-filter_complex",
        fc,
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-t",
        String(duration),
        "-movflags",
        "+faststart",
        outName,
      ];
    }

    const run = await runFfmpeg(resolved.path, args, workRoot);

    // Font fallback detection: libass logs
    //   fontselect: (Family, 700, 0) -> /path/font.ttf, 0, PostScript
    // (no quotes around the resolved token — older regex never matched).
    const wantedFamily = stagedFont.family;
    const fontSelect = run.stderr.match(
      /fontselect:\s*\(([^,)]+)[^)]*\)\s*->\s*([^\n]+)/i
    );
    const requested = fontSelect?.[1]?.trim();
    const resolvedLine = fontSelect?.[2]?.trim() ?? "";
    if (fontSelect && wantedFamily) {
      const wanted = wantedFamily.toLowerCase();
      const hit =
        (requested && requested.toLowerCase().includes(wanted)) ||
        resolvedLine.toLowerCase().includes(wanted) ||
        resolvedLine.toLowerCase().includes("bricolage");
      if (!hit && /arial|dejavu|segoe|sans/i.test(resolvedLine)) {
        console.warn(
          `[ffmpeg-compose-scene] OST font fallback: wanted "${wantedFamily}", libass resolved "${resolvedLine}". Check fontsdir staging / nameID match.`
        );
      }
    }

    const bytes = readFileSync(outPath);
    if (!bytes.length) {
      throw new Error("FFmpeg produced an empty MP4");
    }

    let durationSeconds = duration;
    let durationVerified = false;
    const measured = await probeDurationSeconds(
      resolved.path,
      outName,
      workRoot
    );
    if (measured != null && measured > 0) {
      durationSeconds = measured;
      durationVerified = true;
    }

    return {
      status: "generated",
      provider: "local",
      compositor: "ffmpeg",
      bytes,
      mimeType: "video/mp4",
      width,
      height,
      durationSeconds,
      durationVerified,
    };
  } finally {
    try {
      rmSync(workRoot, { recursive: true, force: true });
    } catch {
      /* best-effort cleanup */
    }
  }
}
