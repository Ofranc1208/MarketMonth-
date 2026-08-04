/**
 * Prove short motion + long voice compose to voice duration (hold pad).
 * Reuses ffmpegComposeSceneVideo — no Studio UI.
 */
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

import { ffmpegComposeSceneVideo } from "../src/brain/render/adapters/ffmpeg-compose-scene";
import { resolveFfmpegPath } from "../src/brain/render/adapters/resolve-ffmpeg-path";
import { runMediaPreflight } from "../src/brain/render/media-preflight";

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", windowsHide: true });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited ${code}`));
    });
  });
}

async function main() {
  const ff = resolveFfmpegPath();
  if (!ff.ok) {
    console.error(ff.error);
    process.exit(2);
  }

  const dir = path.join(process.cwd(), "data/runtime/_compose-smoke");
  mkdirSync(dir, { recursive: true });
  const motion = path.join(dir, "motion-5s.mp4");
  const tone = path.join(dir, "voice-12_69.wav");
  const out = path.join(dir, "final-12_69.mp4");
  const target = 12.69;

  await run(ff.path, [
    "-nostdin",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=navy:s=1080x1920:d=5",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-t",
    "5",
    motion,
  ]);
  await run(ff.path, [
    "-nostdin",
    "-y",
    "-f",
    "lavfi",
    "-i",
    `sine=f=440:d=${target}`,
    tone,
  ]);

  const mp4 = readFileSync(motion);
  const wav = readFileSync(tone);
  const server = createServer((req, res) => {
    if (req.url?.includes("motion")) {
      res.writeHead(200, { "Content-Type": "video/mp4" });
      res.end(mp4);
      return;
    }
    if (req.url?.includes("voice")) {
      res.writeHead(200, { "Content-Type": "audio/wav" });
      res.end(wav);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("no port");
  const port = addr.port;

  try {
    const result = await ffmpegComposeSceneVideo({
      visual: {
        kind: "motion",
        url: `http://127.0.0.1:${port}/motion.mp4`,
      },
      audioUrl: `http://127.0.0.1:${port}/voice.wav`,
      durationSeconds: target,
      output: { width: 1080, height: 1920, fps: 30, format: "mp4" },
      titleOverlay: {
        titleLines: ["Hold end"],
        supportingText: "pad test",
        disclaimer: "Educational only",
        sceneLabel: "Scene 1",
      },
    });
    writeFileSync(out, result.bytes);
    const pre = await runMediaPreflight({
      source: { bytes: result.bytes, hintName: "scene-composed.mp4" },
      expectAudio: true,
      expectWidth: 1080,
      expectHeight: 1920,
      checkUrlReachable: false,
      decodeCheck: true,
    });
    const dur = result.durationSeconds;
    const withinTol = Math.abs(dur - target) <= 0.15;
    console.log(
      JSON.stringify(
        {
          ok: withinTol && pre.ok,
          composedDuration: dur,
          target,
          withinTol,
          durationVerified: result.durationVerified,
          preflight: pre,
          out,
        },
        null,
        2
      )
    );
    if (!withinTol || !pre.ok) process.exit(2);
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error("PAD_SMOKE_FAIL", err);
  process.exit(1);
});
