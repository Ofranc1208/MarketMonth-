import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { ContentAtom } from "@/brain/atom";
import type {
  ContentProductionBundle,
  YouTubeShortFormatPackage,
} from "@/brain/content-studio/schemas/format-package";
import {
  assertImageByteBudget,
  assertPortraitOrientation,
  extensionForMime,
  ImageBytesError,
  normalizeMimeType,
  readImageDimensions,
} from "@/brain/render/adapters/image-bytes";
import {
  sanitizeMediaPathSegment,
  uploadBytesToLocalMedia,
  type LocalMediaStorageDeps,
} from "@/brain/render/adapters/local-media-storage";
import { resolveFfmpegPath } from "@/brain/render/adapters/resolve-ffmpeg-path";
import { uploadSceneVideo } from "@/brain/render/adapters/store-scene-video";
import {
  runMediaPreflight,
  type MediaPreflightResult,
} from "@/brain/render/media-preflight";

import { markDownstreamAfterMotionRegen } from "./asset-stale-rules";
import { mergeDurableEdits } from "./durable-edits";
import {
  persistShortPackageMutation,
  readStudioGeneration,
} from "./persist-short-package";
import { persistSceneRender } from "./render-saved-scene-image/persist-scene-render";
import { resolveLockedShortScene } from "./resolve-locked-short-scene";
import { renderStepLockKey, withRenderStepLock } from "./render-step-lock";
import {
  OPERATOR_STILL_PROVIDER,
  type SceneRenderState,
} from "./scene-render-state";
import { currentImageSourceRevision } from "./scene-source-revision";
import { buildOperatorAcceptedMotion } from "./scene-video-last-good";
import {
  OPERATOR_VIDEO_PROVIDER,
  type SceneVideoState,
} from "./scene-video-state";

const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
const PORTRAIT_ASPECT = 9 / 16;
const PORTRAIT_ASPECT_TOLERANCE = 0.08;
const FFMPEG_FRAME_TIMEOUT_MS = 30_000;

export type ImportSavedSceneStillInput = {
  atomId: string;
  sceneId: string;
  companyIdHint?: string;
  formatId?: string;
  bytes: Buffer;
  mimeType: string;
};

export type ImportSavedSceneStillResult =
  | {
      ok: true;
      atom: ContentAtom;
      sceneId: string;
      render: SceneRenderState;
      video?: SceneVideoState;
      bundle: ContentProductionBundle;
      message: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
      code: string;
      bundle?: ContentProductionBundle;
    };

export type ImportSavedSceneStillDeps = {
  resolve?: typeof resolveLockedShortScene;
  upload?: typeof uploadBytesToLocalMedia;
  persist?: typeof persistSceneRender;
  localMedia?: LocalMediaStorageDeps;
  probeVideo?: (bytes: Buffer) => Promise<MediaPreflightResult>;
  extractFirstFrame?: (bytes: Buffer) => Promise<Buffer>;
  uploadVideo?: typeof uploadSceneVideo;
  persistImportedClip?: (
    bundle: ContentProductionBundle,
    shortPkg: YouTubeShortFormatPackage,
    sceneId: string,
    render: SceneRenderState,
    video: SceneVideoState
  ) => Promise<{
    bundle: ContentProductionBundle;
    shortPkg: YouTubeShortFormatPackage;
  }>;
};

function isMp4Mime(raw: string): boolean {
  const mime = raw.trim().toLowerCase();
  return mime === "video/mp4" || mime === "application/mp4";
}

function looksLikeMp4(bytes: Buffer): boolean {
  return bytes.length >= 12 && bytes.toString("ascii", 4, 8) === "ftyp";
}

function isPortraitNineSixteen(width: number, height: number): boolean {
  if (!(width > 0 && height > width)) return false;
  return Math.abs(width / height - PORTRAIT_ASPECT) <= PORTRAIT_ASPECT_TOLERANCE;
}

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
      reject(
        new Error(`FFmpeg timed out after ${FFMPEG_FRAME_TIMEOUT_MS}ms`)
      );
    }, FFMPEG_FRAME_TIMEOUT_MS);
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
      const tail = stderr.slice(-2_000);
      reject(
        new Error(
          `FFmpeg exited with code ${code ?? "unknown"}${tail ? `: ${tail}` : ""}`
        )
      );
    });
  });
}

async function extractFirstFramePng(bytes: Buffer): Promise<Buffer> {
  const ffmpeg = resolveFfmpegPath();
  if (!ffmpeg.ok) {
    throw new Error(ffmpeg.error);
  }
  const tempDir = mkdtempSync(path.join(tmpdir(), "mm-import-clip-"));
  const inputPath = path.join(tempDir, "clip.mp4");
  const outputPath = path.join(tempDir, "frame.png");
  try {
    writeFileSync(inputPath, bytes);
    await runFfmpeg(
      ffmpeg.path,
      ["-nostdin", "-y", "-i", inputPath, "-frames:v", "1", outputPath],
      tempDir
    );
    return readFileSync(outputPath);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

async function persistImportedMotionClip(
  bundle: ContentProductionBundle,
  shortPkg: YouTubeShortFormatPackage,
  sceneId: string,
  render: SceneRenderState,
  video: SceneVideoState
): Promise<{
  bundle: ContentProductionBundle;
  shortPkg: YouTubeShortFormatPackage;
}> {
  return persistShortPackageMutation({
    atomId: bundle.atomId,
    atomRevision: bundle.atomRevision,
    expectedStudioGeneration: readStudioGeneration(shortPkg),
    sceneId,
    mutate: (latest) => {
      const withAssets = {
        ...latest,
        scenes: latest.scenes.map((scene) =>
          scene.id === sceneId
            ? { ...scene, assetType: "video" as const, render, video }
            : scene
        ),
        durableEdits: mergeDurableEdits(latest.durableEdits, {
          scenes: { [sceneId]: { assetType: "video" } },
        }),
      };
      return markDownstreamAfterMotionRegen(withAssets, sceneId);
    },
  });
}

export async function importYouTubeShortSavedSceneStill(
  input: ImportSavedSceneStillInput,
  deps: ImportSavedSceneStillDeps = {}
): Promise<ImportSavedSceneStillResult> {
  const rawMime = (input.mimeType ?? "").trim().toLowerCase();
  const asVideo =
    isMp4Mime(rawMime) ||
    (rawMime === "application/octet-stream" && looksLikeMp4(input.bytes));
  return withRenderStepLock(
    renderStepLockKey(asVideo ? "video" : "image", input.atomId, input.sceneId),
    () =>
      asVideo
        ? importYouTubeShortSavedSceneMotionLocked(input, deps)
        : importYouTubeShortSavedSceneStillLocked(input, deps)
  );
}

async function importYouTubeShortSavedSceneMotionLocked(
  input: ImportSavedSceneStillInput,
  deps: ImportSavedSceneStillDeps
): Promise<ImportSavedSceneStillResult> {
  const resolve = deps.resolve ?? resolveLockedShortScene;
  const resolved = await resolve({
    atomId: input.atomId,
    sceneId: input.sceneId,
    companyIdHint: input.companyIdHint,
    formatId: input.formatId,
    codePrefix: "short_import",
    featureLabel: "scene clip import",
    lockedAction: "uploading a scene clip",
  });
  if (!resolved.ok) {
    return resolved;
  }

  const { bundle, shortPkg, scene, sceneId, atom } = resolved.resolved;

  if (input.bytes.length === 0) {
    return {
      ok: false,
      status: 422,
      error: "Video file is empty",
      code: "short_import.invalid_bytes",
      bundle,
    };
  }
  if (input.bytes.length > MAX_VIDEO_BYTES) {
    return {
      ok: false,
      status: 422,
      error: "Video file is too large (80 MB max)",
      code: "short_import.invalid_bytes",
      bundle,
    };
  }

  const probe =
    deps.probeVideo ??
    ((bytes: Buffer) =>
      runMediaPreflight({
        source: { bytes, hintName: "import.mp4" },
        expectAudio: false,
        decodeCheck: false,
      }));
  const probed = await probe(input.bytes);
  if (!probed.ok) {
    return {
      ok: false,
      status: 422,
      error: probed.error,
      code: probed.code || "short_import.invalid_video",
      bundle,
    };
  }
  if (!isPortraitNineSixteen(probed.width, probed.height)) {
    return {
      ok: false,
      status: 422,
      error: "Uploaded clip must be vertical (portrait 9:16)",
      code: "short_import.invalid_dimensions",
      bundle,
    };
  }

  const extract = deps.extractFirstFrame ?? extractFirstFramePng;
  let frameBytes: Buffer;
  try {
    frameBytes = await extract(input.bytes);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not read the first frame";
    return {
      ok: false,
      status: 422,
      error: message,
      code: "short_import.frame_extract_failed",
      bundle,
    };
  }
  const frameDims = readImageDimensions(frameBytes);

  const runUploadStill = deps.upload ?? uploadBytesToLocalMedia;
  const atomId = sanitizeMediaPathSegment(input.atomId);
  const sceneSeg = sanitizeMediaPathSegment(sceneId);
  const stamp = randomBytes(6).toString("hex");
  const stillFolder = `atoms/${atomId}/youtube-short/scenes/${sceneSeg}`;
  let stillStored;
  try {
    stillStored = await runUploadStill(
      {
        folder: stillFolder,
        fileName: `import-${stamp}.png`,
        bytes: frameBytes,
        mimeType: "image/png",
      },
      deps.localMedia
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not store the first frame";
    return {
      ok: false,
      status: 503,
      error: message,
      code: "short_import.storage_failed",
      bundle,
    };
  }

  const runUploadVideo = deps.uploadVideo ?? uploadSceneVideo;
  let clipStored;
  try {
    clipStored = await runUploadVideo({
      atomId: input.atomId,
      sceneId,
      bytes: input.bytes,
      mimeType: "video/mp4",
      deps: deps.localMedia,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not store the uploaded clip";
    return {
      ok: false,
      status: 503,
      error: message,
      code: "short_import.storage_failed",
      bundle,
    };
  }

  const now = new Date().toISOString();
  const render: SceneRenderState = {
    status: "succeeded",
    mode: "live",
    provider: OPERATOR_STILL_PROVIDER,
    mediaKind: "image",
    visualPromptUsed: scene.visualPrompt,
    assetTypeUsed: "video",
    sourceRevision: currentImageSourceRevision(
      { ...scene, assetType: "video" },
      shortPkg
    ),
    assetUrl: stillStored.assetUrl,
    assetRef: stillStored.assetRef,
    mimeType: stillStored.mimeType,
    width: frameDims?.width ?? probed.width,
    height: frameDims?.height ?? probed.height,
    storageProvider: stillStored.storageProvider,
    storageFileId: stillStored.storageFileId,
    requestedAt: now,
    startedAt: now,
    completedAt: now,
    updatedAt: now,
  };

  const video: SceneVideoState = {
    status: "succeeded",
    provider: OPERATOR_VIDEO_PROVIDER,
    assetUrl: clipStored.assetUrl,
    assetRef: clipStored.assetRef,
    mimeType: clipStored.mimeType ?? "video/mp4",
    durationSeconds: probed.durationSeconds,
    sourceImageUrl: stillStored.assetUrl,
    sourceImageRef: stillStored.assetRef,
    storageProvider: clipStored.storageProvider,
    storageFileId: clipStored.storageFileId,
    requestedAt: now,
    startedAt: now,
    completedAt: now,
    updatedAt: now,
    lastSuccessfulAsset: {
      assetUrl: clipStored.assetUrl,
      assetRef: clipStored.assetRef,
      mimeType: clipStored.mimeType ?? "video/mp4",
      durationSeconds: probed.durationSeconds,
      sourceImageUrl: stillStored.assetUrl,
      sourceImageRef: stillStored.assetRef,
      createdAt: now,
      storageProvider: clipStored.storageProvider,
      storageFileId: clipStored.storageFileId,
    },
    operatorAcceptedAsset: buildOperatorAcceptedMotion(
      {
        motionPrompt: scene.motionPrompt,
        render,
      },
      now
    ),
  };

  const runPersist = deps.persistImportedClip ?? persistImportedMotionClip;
  const persisted = await runPersist(bundle, shortPkg, sceneId, render, video);

  return {
    ok: true,
    atom,
    sceneId,
    render,
    video,
    bundle: persisted.bundle,
    message: "Clip uploaded",
  };
}

async function importYouTubeShortSavedSceneStillLocked(
  input: ImportSavedSceneStillInput,
  deps: ImportSavedSceneStillDeps
): Promise<ImportSavedSceneStillResult> {
  const resolve = deps.resolve ?? resolveLockedShortScene;
  const resolved = await resolve({
    atomId: input.atomId,
    sceneId: input.sceneId,
    companyIdHint: input.companyIdHint,
    formatId: input.formatId,
    codePrefix: "short_import",
    featureLabel: "scene still import",
    lockedAction: "uploading a scene image",
  });
  if (!resolved.ok) {
    return resolved;
  }

  const { bundle, shortPkg, scene, sceneId, atom } = resolved.resolved;

  let mime: string;
  try {
    mime = normalizeMimeType(input.mimeType);
  } catch (err) {
    const message =
      err instanceof ImageBytesError
        ? err.message
        : "Unsupported image type — use PNG or JPEG";
    return {
      ok: false,
      status: 422,
      error: message,
      code: "short_import.unsupported_mime",
      bundle,
    };
  }
  if (mime !== "image/png" && mime !== "image/jpeg") {
    return {
      ok: false,
      status: 422,
      error: "Upload a PNG or JPEG still, or a vertical 9:16 MP4",
      code: "short_import.unsupported_mime",
      bundle,
    };
  }

  try {
    assertImageByteBudget(input.bytes);
  } catch (err) {
    const message =
      err instanceof ImageBytesError
        ? err.message
        : "Image file is empty or too large";
    return {
      ok: false,
      status: 422,
      error: message,
      code: "short_import.invalid_bytes",
      bundle,
    };
  }

  const dims = readImageDimensions(input.bytes);
  try {
    assertPortraitOrientation(dims);
  } catch (err) {
    const message =
      err instanceof ImageBytesError
        ? "Uploaded image must be vertical (portrait 9:16)"
        : "Uploaded image has invalid dimensions";
    return {
      ok: false,
      status: 422,
      error: message,
      code: "short_import.invalid_dimensions",
      bundle,
    };
  }

  const atomId = sanitizeMediaPathSegment(input.atomId);
  const sceneSeg = sanitizeMediaPathSegment(sceneId);
  const stamp = randomBytes(6).toString("hex");
  const ext = extensionForMime(mime);
  const folder = `atoms/${atomId}/youtube-short/scenes/${sceneSeg}`;
  const fileName = `import-${stamp}.${ext}`;

  const runUpload = deps.upload ?? uploadBytesToLocalMedia;
  let stored;
  try {
    stored = await runUpload(
      {
        folder,
        fileName,
        bytes: input.bytes,
        mimeType: mime,
      },
      deps.localMedia
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not store the uploaded image";
    return {
      ok: false,
      status: 503,
      error: message,
      code: "short_import.storage_failed",
      bundle,
    };
  }

  const now = new Date().toISOString();
  const assetTypeUsed = scene.assetType ?? "image";
  const render: SceneRenderState = {
    status: "succeeded",
    mode: "live",
    provider: OPERATOR_STILL_PROVIDER,
    mediaKind: "image",
    visualPromptUsed: scene.visualPrompt,
    assetTypeUsed,
    sourceRevision: currentImageSourceRevision(scene, shortPkg),
    assetUrl: stored.assetUrl,
    assetRef: stored.assetRef,
    mimeType: stored.mimeType,
    width: dims?.width,
    height: dims?.height,
    storageProvider: stored.storageProvider,
    storageFileId: stored.storageFileId,
    requestedAt: now,
    startedAt: now,
    completedAt: now,
    updatedAt: now,
  };

  const runPersist = deps.persist ?? persistSceneRender;
  const persisted = await runPersist(bundle, shortPkg, sceneId, render);

  return {
    ok: true,
    atom,
    sceneId,
    render,
    bundle: persisted.bundle,
    message: "Image uploaded",
  };
}
