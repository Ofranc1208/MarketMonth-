import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

import { ffmpegComposeSceneVideo } from "../src/brain/render/adapters/ffmpeg-compose-scene";
import { resolveFfmpegPath } from "../src/brain/render/adapters/resolve-ffmpeg-path";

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
  console.log("ffmpeg", ff);
  if (!ff.ok) process.exit(2);

  const dir = path.join(process.cwd(), "data/runtime/_compose-smoke");
  mkdirSync(dir, { recursive: true });
  const plate = path.join(dir, "plate.png");
  const tone = path.join(dir, "tone.wav");

  await run(ff.path, [
    "-nostdin",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=olive:s=768x1344:d=0.1",
    "-frames:v",
    "1",
    plate,
  ]);
  await run(ff.path, [
    "-nostdin",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "sine=f=440:d=0.5",
    tone,
  ]);

  const png = readFileSync(plate);
  const wav = readFileSync(tone);

  const server = createServer((req, res) => {
    if (req.url?.includes("still")) {
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(png);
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
        kind: "still",
        url: `http://127.0.0.1:${port}/still.png`,
      },
      audioUrl: `http://127.0.0.1:${port}/voice.wav`,
      durationSeconds: 0.5,
      output: { width: 1080, height: 1920, fps: 30, format: "mp4" },
      titleOverlay: {
        titleLines: ["Why is", "magnesium", "attracting attention?"],
        supportingText: "Especially before bed.",
        disclaimer: "Educational only — not medical advice",
        sceneLabel: "Scene 1",
        accentWord: "magnesium",
      },
    });
    const out = path.join(dir, "adapter-out.mp4");
    writeFileSync(out, result.bytes);
    console.log(
      JSON.stringify({
        ok: true,
        bytes: result.bytes.length,
        duration: result.durationSeconds,
        verified: result.durationVerified,
        ftyp: result.bytes.slice(4, 8).toString("ascii"),
        out,
      })
    );
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error("SMOKE_FAIL", err);
  process.exit(1);
});
