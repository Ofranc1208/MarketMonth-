/**
 * Server-only local media storage configuration.
 * MarketMonth stores all generated media under MM_MEDIA_ROOT.
 */

import { ImageConfigError } from "./image-provider-config";

export type LocalMediaConfigResolved = {
  root: string;
  baseUrl: string;
};

function trimEnv(name: string): string {
  return (process.env[name] ?? "").trim();
}

function hasValue(name: string): boolean {
  return trimEnv(name).length > 0;
}

/** Normalize and strip trailing slash from a media base URL. */
export function normalizeMediaBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

/**
 * Require local media root + public base URL.
 * Throws with missing variable names only (never values).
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
    root,
    baseUrl: normalizeMediaBaseUrl(baseUrlRaw),
  };
}

/** Alias used at storage boundaries. */
export function requireMediaStorageConfig(): LocalMediaConfigResolved {
  return requireLocalMediaConfig();
}

export function isLocalMediaConfigured(): boolean {
  return hasValue("MM_MEDIA_ROOT") && hasValue("MM_MEDIA_BASE_URL");
}

/** Safe summary — never includes secrets. */
export function toSafeMediaStorageSummary(): Record<string, unknown> {
  return {
    provider: "local",
    localRootConfigured: hasValue("MM_MEDIA_ROOT"),
    localBaseUrlConfigured: hasValue("MM_MEDIA_BASE_URL"),
  };
}
