import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  downloadMediaUrlToFile,
  resolveManagedMediaPath,
} from "./download-media-url";
import { resolveFfmpegPath } from "./resolve-ffmpeg-path";

const FFMPEG_TIMEOUT_MS = 600_000;

function runFfmpeg(
  ffmpegPath: string,
  args: string[],
  cwd: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, {
      cwd,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`FFmpeg concat timed out after ${FFMPEG_TIMEOUT_MS}ms`));
    }, FFMPEG_TIMEOUT_MS);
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
        resolve();
        return;
      }
      reject(
        new Error(
          `FFmpeg concat exited with code ${code ?? "unknown"}: ${stderr.slice(-800)}`
        )
      );
    });
  });
}

export type ConcatSceneClip = {
  sceneId: string;
  url: string;
};

export type FfmpegConcatResult = {
  bytes: Buffer;
  mimeType: "video/mp4";
  sceneIds: string[];
};

/**
 * Concatenate ordered scene MP4s.
 *
 * Each clip is scaled to 1080×1920 and its audio is converted to stereo
 * 44.1 kHz before the join, so a 720p upload can follow a 1080p scene.
 * Output is H.264, yuv420p, 30 fps, AAC stereo.
 */
export async function ffmpegConcatSceneClips(
  clips: ConcatSceneClip[]
): Promise<FfmpegConcatResult> {
  if (clips.length === 0) {
    throw new Error("No scene clips to concatenate");
  }

  const ffmpeg = resolveFfmpegPath();
  if (!ffmpeg.ok) {
    throw new Error(ffmpeg.error);
  }

  const tempDir = mkdtempSync(path.join(tmpdir(), "mm-concat-"));
  try {
    const inputArgs: string[] = [];
    const filters: string[] = [];
    const joined: string[] = [];
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      const managed = resolveManagedMediaPath(clip.url);
      let localPath = managed;
      if (!localPath) {
        const localName = `scene_${String(i).padStart(3, "0")}.mp4`;
        localPath = path.join(tempDir, localName);
        await downloadMediaUrlToFile(clip.url, localPath, "clip");
      }
      inputArgs.push("-i", localPath);
      filters.push(
        `[${i}:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${i}]`
      );
      filters.push(
        `[${i}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[a${i}]`
      );
      joined.push(`[v${i}][a${i}]`);
    }
    filters.push(`${joined.join("")}concat=n=${clips.length}:v=1:a=1[v][a]`);

    const outPath = path.join(tempDir, "final-short.mp4");

    await runFfmpeg(
      ffmpeg.path,
      [
        "-y",
        ...inputArgs,
        "-filter_complex",
        filters.join(";"),
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-r",
        "30",
        "-c:a",
        "aac",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        outPath,
      ],
      tempDir
    );

    const bytes = readFileSync(outPath);
    if (bytes.length === 0) {
      throw new Error("Concat produced empty output");
    }

    return {
      bytes,
      mimeType: "video/mp4",
      sceneIds: clips.map((c) => c.sceneId),
    };
  } finally {
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch {
      /* best-effort */
    }
  }
}
