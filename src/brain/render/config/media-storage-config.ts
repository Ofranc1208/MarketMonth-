/**
 * Server-only media storage configuration.
 * Defaults to ImageKit; local mode is opt-in via MM_MEDIA_STORAGE=local.
 */

import {
  ImageConfigError,
  requireImageKitConfig,
  type ImageKitConfigResolved,
} from "./image-provider-config";
import type { MediaStorageProvider } from "../media-storage.types";

export type LocalMediaConfigResolved = {
  provider: "local";
  root: string;
  baseUrl: string;
};

export type ImageKitMediaConfigResolved = {
  provider: "imagekit";
  imagekit: ImageKitConfigResolved;
};

export type MediaStorageConfigResolved =
  | LocalMediaConfigResolved
  | ImageKitMediaConfigResolved;

function trimEnv(name: string): string {
  return (process.env[name] ?? "").trim();
}

function hasValue(name: string): boolean {
  return trimEnv(name).length > 0;
}

/**
 * Resolve storage provider. Absent / empty MM_MEDIA_STORAGE → imagekit.
 * Throws on unsupported values.
 */
export function resolveMediaStorageProvider(): MediaStorageProvider {
  const raw = trimEnv("MM_MEDIA_STORAGE").toLowerCase();
  if (!raw || raw === "imagekit") return "imagekit";
  if (raw === "local") return "local";
  throw new ImageConfigError(
    "media_storage_invalid_provider",
    `Unsupported MM_MEDIA_STORAGE value (supported: imagekit, local)`,
    false
  );
}

/** Normalize and strip trailing slash from a media base URL. */
export function normalizeMediaBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

/**
 * Resolve full media storage config for the active provider.
 * ImageKit mode preserves IMAGEKIT_* validation.
 * Local mode requires MM_MEDIA_ROOT + MM_MEDIA_BASE_URL.
 */
export function requireMediaStorageConfig(): MediaStorageConfigResolved {
  const provider = resolveMediaStorageProvider();
  if (provider === "imagekit") {
    return {
      provider: "imagekit",
      imagekit: requireImageKitConfig(),
    };
  }
  return requireLocalMediaConfig();
}

/**
 * Resolve local disk root + public base URL.
 * Used by the local adapter and /api/media regardless of which provider
 * is currently selected for uploads (Phase 1 keeps uploads on ImageKit).
 */
export function requireLocalMediaConfig(): LocalMediaConfigResolved {
  const root = trimEnv("MM_MEDIA_ROOT");
  const baseUrlRaw = trimEnv("MM_MEDIA_BASE_URL");
  const missing: string[] = [];
  if (!root) missing.push("MM_MEDIA_ROOT");
  if (!baseUrlRaw) missing.push("MM_MEDIA_BASE_URL");
  if (missing.length > 0) {
    throw new ImageConfigError(
      "local_media_not_configured",
      `Local media storage not configured (missing: ${missing.join(", ")})`,
      false
    );
  }

  return {
    provider: "local",
    root,
    baseUrl: normalizeMediaBaseUrl(baseUrlRaw),
  };
}

/** Safe summary — never includes secrets. */
export function toSafeMediaStorageSummary(): Record<string, unknown> {
  let provider: string = "imagekit";
  try {
    provider = resolveMediaStorageProvider();
  } catch {
    provider = "invalid";
  }
  return {
    provider,
    localRootConfigured: hasValue("MM_MEDIA_ROOT"),
    localBaseUrlConfigured: hasValue("MM_MEDIA_BASE_URL"),
    imagekitConfigured:
      hasValue("IMAGEKIT_PUBLIC_KEY") &&
      hasValue("IMAGEKIT_PRIVATE_KEY") &&
      hasValue("IMAGEKIT_URL_ENDPOINT"),
  };
}
