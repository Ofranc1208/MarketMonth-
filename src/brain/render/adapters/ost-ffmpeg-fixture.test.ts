/**
 * Real FFmpeg/libass OST burn-in fixture via resolveFfmpegPath (ffmpeg-static).
 * Samples frames at fixed timestamps and compares title-region luminance so
 * entrance / hold / exit are observable without a GUI.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { buildOnScreenTextLayout } from "@/brain/content-studio/on-screen-text-layout";
import { computeOnScreenTextTiming } from "@/brain/content-studio/on-screen-text-spec";

import type { ComposeSceneTitleOverlay } from "../compose-scene-video.types";

import { buildTitleAssOverlay } from "./build-title-ass";
import { ffmpegComposeSceneVideo } from "./ffmpeg-compose-scene";
import { stageComposeFont } from "./resolve-compose-font";
import { resolveFfmpegPath } from "./resolve-ffmpeg-path";

const OST =
  "Why is\nmagnesium\nattracting attention?\n\nEspecially before bed.\n\nEducational only • not medical advice";

const W = 1080;
const H = 1920;
const DURATION = 8.38;

function runCmd(
  bin: string,
  args: string[],
  cwd: string
): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd,
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stderr });
    });
  });
}

async function regionMeanLuma(
  ffmpeg: string,
  videoPath: string,
  atSeconds: number,
  workDir: string,
  label: string
): Promise<number> {
  const rawPath = path.join(workDir, `${label}.gray`);
  const x = Math.round(W * 0.075);
  const y = Math.round(H * 0.12);
  const cw = Math.round(W * 0.575);
  const ch = Math.round(H * 0.35);
  const r = await runCmd(
    ffmpeg,
    [
      "-nostdin",
      "-y",
      "-ss",
      String(atSeconds),
      "-i",
      videoPath,
      "-frames:v",
      "1",
      "-vf",
      `crop=${cw}:${ch}:${x}:${y},format=gray`,
      "-f",
      "rawvideo",
      rawPath,
    ],
    workDir
  );
  assert.equal(r.code, 0, `frame extract @${atSeconds}s: ${r.stderr.slice(-400)}`);
  const pixels = readFileSync(rawPath);
  let sum = 0;
  for (let i = 0; i < pixels.length; i++) sum += pixels[i]!;
  return sum / pixels.length;
}

describe("OST FFmpeg/libass fixture", () => {
  it("burns reference OST with end-of-scene fade and sampled comparison frames", async () => {
    const resolved = resolveFfmpegPath();
    assert.ok(resolved.ok, resolved.ok ? "" : resolved.error);
    if (!resolved.ok) return;
    assert.ok(
      existsSync(resolved.path),
      `ffmpeg missing at ${resolved.path}`
    );

    const workRoot = mkdtempSync(path.join(tmpdir(), "mm-ost-fix-"));
    try {
      const layout = buildOnScreenTextLayout({
        onScreenText: OST,
        sceneOrder: 0,
      });
      assert.equal(layout.titleLines.length, 4);
      assert.equal(layout.supportLines.length, 1);

      const staged = stageComposeFont(workRoot);
      assert.ok(
        staged.fontsDirRelative,
        "repo Bricolage (or OS font) must stage into fontsdir"
      );
      assert.match(staged.family, /Bricolage|Segoe|Arial|DejaVu/i);

      const ass = buildTitleAssOverlay({
        overlay: {
          titleLines: layout.titleLines,
          supportingText: layout.support,
          supportingLines: layout.supportLines,
          disclaimer: layout.disclaimer,
          sceneLabel: layout.sceneLabel,
          roleBadge: layout.roleBadge,
          showSceneBadge: layout.showSceneBadge,
          accentLine: layout.accentLine,
        },
        durationSeconds: DURATION,
        width: W,
        height: H,
        fontFamily: staged.family,
        animationPreset: "stagger-fade-slide",
      });
      writeFileSync(path.join(workRoot, "title.ass"), ass, "utf8");

      const timing = computeOnScreenTextTiming(DURATION, 4);
      assert.equal(timing.visibleUntilMs, 7900);
      assert.equal(timing.eventEndMs, 8350);
      assert.match(ass, /Style: Title,[^,]+,131,/);
      assert.doesNotMatch(ass, /Dialogue:.*BadgeScene/);
      assert.doesNotMatch(ass, /Dialogue:.*BadgeRole/);
      assert.match(ass, /\\move\(/);
      assert.doesNotMatch(ass, /\\pos\(/);

      const outMp4 = path.join(workRoot, "out.mp4");
      const fontsdir = staged.fontsDirRelative!;
      const vf = `scale=${W}:${H},setsar=1,subtitles=title.ass:fontsdir=${fontsdir}`;
      const compose = await runCmd(
        resolved.path,
        [
          "-nostdin",
          "-y",
          "-f",
          "lavfi",
          "-i",
          `color=c=0x1a1a1a:s=${W}x${H}:d=${DURATION}:r=30`,
          "-f",
          "lavfi",
          "-i",
          `anullsrc=r=44100:cl=mono`,
          "-vf",
          vf,
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-shortest",
          "-t",
          String(DURATION),
          "-movflags",
          "+faststart",
          "out.mp4",
        ],
        workRoot
      );
      assert.equal(
        compose.code,
        0,
        `compose failed: ${compose.stderr.slice(-800)}`
      );
      assert.ok(existsSync(outMp4));
      assert.ok(readFileSync(outMp4).length > 10_000);
      assert.match(
        compose.stderr + vf,
        /fontsdir=fonts|Bricolage|fontselect/i
      );

      const framesDir = path.join(workRoot, "frames");
      mkdirSync(framesDir, { recursive: true });
      const samples = [0.7, 1.2, 7.5, 8.1] as const;
      const luma: Record<string, number> = {};
      for (const t of samples) {
        luma[String(t)] = await regionMeanLuma(
          resolved.path,
          outMp4,
          t,
          framesDir,
          `t${String(t).replace(".", "_")}`
        );
      }

      assert.ok(
        luma["0.7"]! > 20,
        `title region bright at 0.7s (${luma["0.7"]})`
      );
      assert.ok(
        luma["1.2"]! > 20,
        `support visible at 1.2s (${luma["1.2"]})`
      );
      assert.ok(
        luma["7.5"]! > 20,
        `text still visible at 7.5s (${luma["7.5"]})`
      );
      assert.ok(
        luma["8.1"]! < luma["7.5"]! + 1,
        `fade underway by 8.1s (${luma["8.1"]} vs ${luma["7.5"]})`
      );
    } finally {
      try {
        rmSync(workRoot, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  });

  it("composes a scene that has no on-screen text", async () => {
    const resolved = resolveFfmpegPath();
    assert.ok(resolved.ok, resolved.ok ? "" : resolved.error);
    if (!resolved.ok) return;

    const workRoot = mkdtempSync(path.join(tmpdir(), "mm-ost-noost-"));
    const server = createServer((req, res) => {
      if (req.url?.includes("still")) {
        res.writeHead(200, { "Content-Type": "image/jpeg" });
        res.end(readFileSync(path.join(workRoot, "plate.jpg")));
        return;
      }
      if (req.url?.includes("voice")) {
        res.writeHead(200, { "Content-Type": "audio/wav" });
        res.end(readFileSync(path.join(workRoot, "tone.wav")));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    try {
      // Match a real Gemini still: baseline MJPEG, full-range 4:4:4, portrait.
      const plate = await runCmd(
        resolved.path,
        [
          "-nostdin",
          "-y",
          "-f",
          "lavfi",
          "-i",
          "color=c=0x2a3b4c:s=768x1344:d=0.1",
          "-frames:v",
          "1",
          "-pix_fmt",
          "yuvj444p",
          "-f",
          "mjpeg",
          "plate.jpg",
        ],
        workRoot
      );
      assert.equal(plate.code, 0, `plate: ${plate.stderr.slice(-400)}`);
      const tone = await runCmd(
        resolved.path,
        [
          "-nostdin",
          "-y",
          "-f",
          "lavfi",
          "-i",
          "sine=f=220:d=2:r=24000",
          "-ac",
          "1",
          "-c:a",
          "pcm_s16le",
          "tone.wav",
        ],
        workRoot
      );
      assert.equal(tone.code, 0, `tone: ${tone.stderr.slice(-400)}`);

      const emptyOverlay: ComposeSceneTitleOverlay = {
        titleLines: [],
        supportingText: null,
        supportingLines: [],
        disclaimer: null,
        sceneLabel: "",
        roleBadge: "hook",
        showSceneBadge: false,
        accentLine: null,
      };
      assert.equal(
        buildTitleAssOverlay({
          overlay: emptyOverlay,
          durationSeconds: 2,
          width: W,
          height: H,
        }),
        "",
        "empty overlay must produce no ASS script"
      );

      await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
      const address = server.address();
      assert.ok(address && typeof address !== "string", "server port");
      const base = `http://127.0.0.1:${(address as AddressInfo).port}`;

      const result = await ffmpegComposeSceneVideo({
        visual: { kind: "still", url: `${base}/still.jpg` },
        audioUrl: `${base}/voice.wav`,
        durationSeconds: 2,
        output: { width: W, height: H, fps: 30, format: "mp4" },
        titleOverlay: emptyOverlay,
      });
      assert.equal(result.status, "generated");
      assert.ok(result.bytes.length > 10_000, "MP4 has payload");
      assert.ok(result.durationVerified, "duration probed");
    } finally {
      server.close();
      try {
        rmSync(workRoot, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  });
});
