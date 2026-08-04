import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

import {
  mimeTypeFromLocalPath,
  tryResolveManagedMediaAbsolutePath,
  type LocalMediaStorageDeps,
} from "./local-media-storage";

/** CDN / asset download roles for attributed errors. */
export type MediaDownloadRole = "visual" | "audio" | "clip" | "still";

export type DownloadMediaUrlResult = {
  bytes: Buffer;
  mimeType: string;
  /** Absolute path when resolved from MM_MEDIA_ROOT without HTTP. */
  localPath?: string;
};

export type DownloadMediaUrlDeps = {
  /** Test injection — bypasses network. */
  fetchImpl?: typeof fetch;
  /** Test injection — bypasses retry backoff waits. */
  sleep?: (ms: number) => Promise<void>;
  /** Local media root/base overrides (tests). */
  localMedia?: LocalMediaStorageDeps;
};

const DOWNLOAD_TIMEOUT_MS = 60_000;
const MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 500;

/** Transient CDN / gateway statuses only — never 403/404 (config / missing object). */
const RETRYABLE_HTTP_STATUS = new Set([408, 429, 500, 502, 503, 504]);

const RETRYABLE_NETWORK =
  /(etimedout|econnreset|econnrefused|epipe|socket hang up|fetch failed|networkerror|enotfound)/i;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname || "unknown-host";
  } catch {
    return "invalid-url";
  }
}

function requestIdFrom(res: Response): string | undefined {
  const headers = ["x-request-id", "cf-ray", "x-amz-request-id"];
  for (const name of headers) {
    const value = res.headers.get(name)?.trim();
    if (value) return value.slice(0, 80);
  }
  return undefined;
}

function formatDownloadError(input: {
  role: MediaDownloadRole;
  status?: number;
  host: string;
  requestId?: string;
  detail?: string;
}): string {
  const statusPart =
    input.status != null ? ` (${input.status})` : "";
  const idPart = input.requestId ? ` request-id=${input.requestId}` : "";
  const detailPart = input.detail?.trim()
    ? `: ${input.detail.trim().slice(0, 120)}`
    : "";
  return `Download failed for ${input.role}${statusPart} from ${input.host}${idPart}${detailPart}`;
}

/**
 * True for statuses/errors worth a bounded retry. 403 and 404 are terminal.
 */
export function isTransientMediaDownloadFailure(err: unknown): boolean {
  if (err instanceof MediaDownloadError) {
    if (err.status != null) return RETRYABLE_HTTP_STATUS.has(err.status);
    return err.code === "timeout" || err.code === "network";
  }
  if (err instanceof Error && err.name === "AbortError") return true;
  const message = err instanceof Error ? err.message : String(err ?? "");
  return RETRYABLE_NETWORK.test(message);
}

export class MediaDownloadError extends Error {
  readonly role: MediaDownloadRole;
  readonly status?: number;
  readonly host: string;
  readonly requestId?: string;
  readonly code: "http" | "empty" | "timeout" | "network";

  constructor(input: {
    role: MediaDownloadRole;
    host: string;
    status?: number;
    requestId?: string;
    detail?: string;
    code: "http" | "empty" | "timeout" | "network";
  }) {
    super(
      formatDownloadError({
        role: input.role,
        status: input.status,
        host: input.host,
        requestId: input.requestId,
        detail: input.detail,
      })
    );
    this.name = "MediaDownloadError";
    this.role = input.role;
    this.status = input.status;
    this.host = input.host;
    this.requestId = input.requestId;
    this.code = input.code;
  }
}

function parseRetryAfterMs(res: Response): number | null {
  const raw = res.headers.get("retry-after")?.trim();
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.floor(seconds * 1000), 10_000);
  }
  const when = Date.parse(raw);
  if (Number.isFinite(when)) {
    return Math.min(Math.max(0, when - Date.now()), 10_000);
  }
  return null;
}

async function fetchOnce(
  url: string,
  role: MediaDownloadRole,
  fetchImpl: typeof fetch
): Promise<DownloadMediaUrlResult> {
  const host = hostOf(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    const requestId = requestIdFrom(res);
    if (!res.ok) {
      let detail: string | undefined;
      try {
        detail = (await res.text()).slice(0, 120);
      } catch {
        /* ignore body read failures */
      }
      const err = new MediaDownloadError({
        role,
        host,
        status: res.status,
        requestId,
        detail,
        code: "http",
      });
      // Attach Retry-After for callers that retry 429.
      (err as MediaDownloadError & { retryAfterMs?: number }).retryAfterMs =
        parseRetryAfterMs(res) ?? undefined;
      throw err;
    }
    const ab = await res.arrayBuffer();
    const bytes = Buffer.from(ab);
    if (!bytes.length) {
      throw new MediaDownloadError({
        role,
        host,
        requestId,
        detail: "empty body",
        code: "empty",
      });
    }
    const mime =
      res.headers.get("content-type")?.split(";")[0]?.trim() ||
      "application/octet-stream";
    return { bytes, mimeType: mime };
  } catch (err) {
    if (err instanceof MediaDownloadError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new MediaDownloadError({
        role,
        host,
        detail: "timed out",
        code: "timeout",
      });
    }
    const message =
      err instanceof Error ? err.message.slice(0, 120) : "network error";
    throw new MediaDownloadError({
      role,
      host,
      detail: message,
      code: "network",
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve MarketMonth-managed media to an absolute path under MM_MEDIA_ROOT,
 * or null when the URL is an external HTTP(S) source.
 */
export function resolveManagedMediaPath(
  url: string,
  deps: DownloadMediaUrlDeps = {}
): string | null {
  return tryResolveManagedMediaAbsolutePath(url, deps.localMedia);
}

/**
 * Load media bytes from managed local storage or an external HTTP(S) URL.
 * Bounded retry applies only to transient network/HTTP statuses.
 */
export async function downloadMediaUrl(
  url: string,
  role: MediaDownloadRole,
  deps: DownloadMediaUrlDeps = {}
): Promise<DownloadMediaUrlResult> {
  const trimmed = url.trim();
  if (!trimmed) {
    throw new MediaDownloadError({
      role,
      host: "missing-url",
      detail: "empty url",
      code: "http",
      status: 400,
    });
  }

  const localPath = resolveManagedMediaPath(trimmed, deps);
  if (localPath) {
    try {
      const bytes = readFileSync(localPath);
      if (!bytes.length) {
        throw new MediaDownloadError({
          role,
          host: "local-media",
          detail: "empty body",
          code: "empty",
        });
      }
      return {
        bytes,
        mimeType: mimeTypeFromLocalPath(localPath),
        localPath,
      };
    } catch (err) {
      if (err instanceof MediaDownloadError) throw err;
      throw new MediaDownloadError({
        role,
        host: "local-media",
        detail: err instanceof Error ? err.message.slice(0, 120) : "read failed",
        code: "http",
        status: 404,
      });
    }
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const wait = deps.sleep ?? sleep;
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      return await fetchOnce(trimmed, role, fetchImpl);
    } catch (err) {
      lastError = err;
      if (attempt === MAX_ATTEMPTS || !isTransientMediaDownloadFailure(err)) {
        break;
      }
      const retryAfter =
        err instanceof MediaDownloadError
          ? (err as MediaDownloadError & { retryAfterMs?: number }).retryAfterMs
          : undefined;
      const backoff =
        retryAfter != null && retryAfter > 0
          ? retryAfter
          : RETRY_BASE_MS * attempt + Math.floor(Math.random() * 250);
      await wait(backoff);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError));
}

/**
 * Materialize media to a work-dir path.
 * Managed local files are copied (or the absolute path is returned via localPath).
 */
export async function downloadMediaUrlToFile(
  url: string,
  destPath: string,
  role: MediaDownloadRole,
  deps: DownloadMediaUrlDeps = {}
): Promise<DownloadMediaUrlResult> {
  const localPath = resolveManagedMediaPath(url, deps);
  if (localPath) {
    copyFileSync(localPath, destPath);
    const bytes = readFileSync(destPath);
    return {
      bytes,
      mimeType: mimeTypeFromLocalPath(localPath),
      localPath,
    };
  }
  const result = await downloadMediaUrl(url, role, deps);
  writeFileSync(destPath, result.bytes);
  return result;
}

/** Guess image mime from URL extension when Content-Type is missing. */
export function guessImageMimeFromUrl(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes(".jpg") || lower.includes(".jpeg")) return "image/jpeg";
  if (lower.includes(".webp")) return "image/webp";
  return "image/png";
}
