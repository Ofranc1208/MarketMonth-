/**
 * Local disk media storage adapter (Phase 1 foundation).
 * Not wired into production upload orchestrators yet.
 */

import { existsSync, mkdirSync, unlinkSync, statSync } from "node:fs";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";

import {
  normalizeMediaBaseUrl,
  requireLocalMediaConfig,
  type LocalMediaConfigResolved,
} from "../config/media-storage-config";
import { ImageConfigError } from "../config/image-provider-config";
import type { StoredMediaAsset } from "../media-storage.types";
import { sanitizeImageKitPathSegment } from "./imagekit-core";

export const LOCAL_MEDIA_ALLOWED_MIME = [
  "image/jpeg",
  "image/png",
  "audio/wav",
  "video/mp4",
] as const;

export type LocalMediaAllowedMime = (typeof LOCAL_MEDIA_ALLOWED_MIME)[number];

export type LocalMediaStorageDeps = {
  /** Override root (tests). */
  root?: string;
  /** Override public base URL (tests). */
  baseUrl?: string;
};

export class LocalMediaStorageError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "LocalMediaStorageError";
    this.code = code;
  }
}

const MIME_TO_EXT: Record<LocalMediaAllowedMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "audio/wav": "wav",
  "video/mp4": "mp4",
};

function resolveConfig(deps: LocalMediaStorageDeps = {}): LocalMediaConfigResolved {
  if (deps.root && deps.baseUrl) {
    return {
      provider: "local",
      root: deps.root,
      baseUrl: normalizeMediaBaseUrl(deps.baseUrl),
    };
  }
  const fromEnv = requireLocalMediaConfig();
  return {
    provider: "local",
    root: deps.root ?? fromEnv.root,
    baseUrl: normalizeMediaBaseUrl(deps.baseUrl ?? fromEnv.baseUrl),
  };
}

/** Sanitize one path segment (folder or file stem). */
export function sanitizeLocalMediaSegment(value: string): string {
  return sanitizeImageKitPathSegment(value);
}

function normalizeMime(raw: string): LocalMediaAllowedMime {
  const mime = raw.trim().toLowerCase();
  const normalized = mime === "image/jpg" ? "image/jpeg" : mime;
  if (
    (LOCAL_MEDIA_ALLOWED_MIME as readonly string[]).includes(normalized)
  ) {
    return normalized as LocalMediaAllowedMime;
  }
  throw new LocalMediaStorageError(
    "unsupported_media_mime_type",
    `Unsupported local media MIME type: ${raw.trim().slice(0, 40) || "(empty)"}`
  );
}

function extensionForMime(mime: LocalMediaAllowedMime): string {
  return MIME_TO_EXT[mime];
}

function assertNoTraversalSegments(segments: string[]): void {
  for (const segment of segments) {
    if (!segment || segment === "." || segment === "..") {
      throw new LocalMediaStorageError(
        "invalid_media_path",
        "Invalid media path segment"
      );
    }
    if (segment.includes("\0")) {
      throw new LocalMediaStorageError(
        "invalid_media_path",
        "Invalid media path segment"
      );
    }
  }
}

/**
 * Split a relative storage id / folder into safe segments.
 * Rejects absolute paths and traversal.
 */
export function splitSafeRelativePath(relative: string): string[] {
  const trimmed = relative.trim().replace(/\\/g, "/");
  if (!trimmed) {
    throw new LocalMediaStorageError("invalid_media_path", "Empty media path");
  }
  if (path.win32.isAbsolute(trimmed) || path.posix.isAbsolute(trimmed)) {
    throw new LocalMediaStorageError(
      "invalid_media_path",
      "Absolute media paths are not allowed"
    );
  }
  if (/^[a-zA-Z]:/.test(trimmed)) {
    throw new LocalMediaStorageError(
      "invalid_media_path",
      "Absolute media paths are not allowed"
    );
  }
  const segments = trimmed.split("/").filter((s) => s.length > 0);
  assertNoTraversalSegments(segments);
  return segments;
}

/** Ensure candidate is inside root (after normalize). */
export function assertPathInsideRoot(root: string, candidate: string): string {
  const rootResolved = path.resolve(root);
  const candidateResolved = path.resolve(candidate);
  const rel = path.relative(rootResolved, candidateResolved);
  if (
    rel.startsWith("..") ||
    path.isAbsolute(rel) ||
    rel.includes(`..${path.sep}`)
  ) {
    throw new LocalMediaStorageError(
      "path_outside_media_root",
      "Resolved path is outside MM_MEDIA_ROOT"
    );
  }
  return candidateResolved;
}

/**
 * Resolve storageFileId (relative path under root) to an absolute file path.
 */
export function resolveLocalMediaAbsolutePath(
  storageFileId: string,
  deps: LocalMediaStorageDeps = {}
): string {
  const config = resolveConfig(deps);
  const segments = splitSafeRelativePath(storageFileId).map((s) =>
    sanitizeLocalMediaSegment(s)
  );
  // Re-check after sanitize (empty after sanitize → reject)
  if (segments.some((s) => !s)) {
    throw new LocalMediaStorageError(
      "invalid_media_path",
      "Invalid media path segment"
    );
  }
  const joined = path.resolve(config.root, ...segments);
  return assertPathInsideRoot(config.root, joined);
}

function buildAssetUrl(baseUrl: string, storageFileId: string): string {
  const encoded = storageFileId
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `${normalizeMediaBaseUrl(baseUrl)}/${encoded}`;
}

function uniqueFileName(dir: string, fileName: string): string {
  const parsed = path.parse(fileName);
  const base = sanitizeLocalMediaSegment(parsed.name) || "file";
  const ext = parsed.ext.replace(/^\./, "").toLowerCase();
  const safeExt = sanitizeLocalMediaSegment(ext);
  let candidate = safeExt ? `${base}.${safeExt}` : base;
  if (!existsSync(path.join(dir, candidate))) return candidate;
  for (let i = 0; i < 8; i += 1) {
    const suffix = randomBytes(4).toString("hex");
    candidate = safeExt ? `${base}-${suffix}.${safeExt}` : `${base}-${suffix}`;
    if (!existsSync(path.join(dir, candidate))) return candidate;
  }
  candidate = safeExt
    ? `${base}-${Date.now()}-${randomBytes(3).toString("hex")}.${safeExt}`
    : `${base}-${Date.now()}-${randomBytes(3).toString("hex")}`;
  return candidate;
}

export type LocalMediaUploadInput = {
  folder: string;
  fileName: string;
  bytes: Buffer;
  mimeType: string;
};

/**
 * Upload media bytes to local disk under MM_MEDIA_ROOT.
 */
export async function uploadBytesToLocalMedia(
  input: LocalMediaUploadInput,
  deps: LocalMediaStorageDeps = {}
): Promise<StoredMediaAsset> {
  const config = resolveConfig(deps);
  if (!input.bytes?.length) {
    throw new LocalMediaStorageError(
      "empty_media_bytes",
      "Local media upload requires non-empty bytes"
    );
  }

  const mime = normalizeMime(input.mimeType);
  const expectedExt = extensionForMime(mime);

  const folderSegments = splitSafeRelativePath(input.folder).map((s) =>
    sanitizeLocalMediaSegment(s)
  );
  if (folderSegments.some((s) => !s)) {
    throw new LocalMediaStorageError(
      "invalid_media_path",
      "Invalid media folder"
    );
  }

  const parsedName = path.parse(input.fileName.replace(/\\/g, "/"));
  if (parsedName.dir && parsedName.dir !== ".") {
    throw new LocalMediaStorageError(
      "invalid_media_path",
      "fileName must not include directory segments"
    );
  }
  const stem = sanitizeLocalMediaSegment(parsedName.name);
  if (!stem) {
    throw new LocalMediaStorageError(
      "invalid_media_path",
      "Invalid media fileName"
    );
  }
  // Preserve consistent extension from MIME (ignore mismatched client ext).
  const desiredName = `${stem}.${expectedExt}`;

  const absDir = assertPathInsideRoot(
    config.root,
    path.resolve(config.root, ...folderSegments)
  );
  await mkdir(absDir, { recursive: true });

  const finalName = uniqueFileName(absDir, desiredName);
  const absFile = assertPathInsideRoot(
    config.root,
    path.join(absDir, finalName)
  );

  // Atomic-ish write via temp then rename would be nicer; writeFile is enough for Phase 1.
  await writeFile(absFile, input.bytes);

  const storageFileId = [...folderSegments, finalName].join("/");
  return {
    assetRef: `localmedia://${storageFileId}`,
    assetUrl: buildAssetUrl(config.baseUrl, storageFileId),
    storageProvider: "local",
    storageFileId,
    mimeType: mime,
    bytes: input.bytes.length,
    filePath: storageFileId,
  };
}

/**
 * Best-effort delete under MM_MEDIA_ROOT.
 * Missing file → ok (idempotent), matching ImageKit 404 behavior.
 */
export async function deleteLocalMediaFile(
  storageFileId: string,
  deps: LocalMediaStorageDeps = {}
): Promise<{ ok: true } | { ok: false; error: string }> {
  const id = storageFileId.trim();
  if (!id) {
    return { ok: false, error: "storageFileId is required" };
  }
  try {
    const abs = resolveLocalMediaAbsolutePath(id, deps);
    if (!existsSync(abs)) {
      return { ok: true };
    }
    const st = statSync(abs);
    if (!st.isFile()) {
      return { ok: false, error: "storageFileId does not refer to a file" };
    }
    unlinkSync(abs);
    return { ok: true };
  } catch (err) {
    if (err instanceof LocalMediaStorageError || err instanceof ImageConfigError) {
      return { ok: false, error: err.message.slice(0, 200) };
    }
    const message =
      err instanceof Error ? err.message.slice(0, 200) : "Local media delete failed";
    return { ok: false, error: message };
  }
}

/** Guess Content-Type from file extension for serving. */
export function mimeTypeFromLocalPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".mp4")) return "video/mp4";
  return "application/octet-stream";
}

/** Ensure parent dirs exist (used by tests). */
export function ensureLocalMediaRoot(root: string): void {
  mkdirSync(root, { recursive: true });
}
