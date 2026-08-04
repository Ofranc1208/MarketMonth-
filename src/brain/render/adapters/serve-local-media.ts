/**
 * HTTP serving helpers for local media files (GET / HEAD / Range).
 */

import { createReadStream, existsSync, statSync } from "node:fs";
import { Readable } from "node:stream";

import type { LocalMediaStorageDeps } from "./local-media-storage";
import {
  LocalMediaStorageError,
  mimeTypeFromLocalPath,
  resolveLocalMediaAbsolutePath,
} from "./local-media-storage";

export type ServeLocalMediaInput = {
  /** Path segments from /api/media/[...path] */
  pathSegments: string[];
  method: "GET" | "HEAD";
  rangeHeader?: string | null;
  deps?: LocalMediaStorageDeps;
};

function decodeSegments(segments: string[]): string {
  if (!segments.length) {
    throw new LocalMediaStorageError("invalid_media_path", "Missing media path");
  }
  const decoded = segments.map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      throw new LocalMediaStorageError(
        "invalid_media_path",
        "Invalid media path encoding"
      );
    }
  });
  return decoded.join("/");
}

export type ParsedByteRange =
  | { kind: "none" }
  | { kind: "invalid" }
  | { kind: "unsatisfiable" }
  | { kind: "ok"; start: number; end: number };

/**
 * Parse a single HTTP Range header for bytes.
 * Only `bytes=start-end` / `bytes=start-` / `bytes=-suffix` are accepted.
 */
export function parseBytesRange(
  rangeHeader: string | null | undefined,
  size: number
): ParsedByteRange {
  if (size <= 0) return { kind: "unsatisfiable" };
  const raw = (rangeHeader ?? "").trim();
  if (!raw) return { kind: "none" };
  if (!raw.toLowerCase().startsWith("bytes=")) return { kind: "invalid" };
  const spec = raw.slice("bytes=".length).trim();
  // Multiple ranges not supported.
  if (spec.includes(",")) return { kind: "invalid" };

  if (spec.startsWith("-")) {
    const suffix = Number(spec.slice(1));
    if (!Number.isInteger(suffix) || suffix <= 0) return { kind: "invalid" };
    if (suffix >= size) {
      return { kind: "ok", start: 0, end: size - 1 };
    }
    return { kind: "ok", start: size - suffix, end: size - 1 };
  }

  const [startRaw, endRaw] = spec.split("-");
  if (startRaw === undefined || startRaw === "") return { kind: "invalid" };
  const start = Number(startRaw);
  if (!Number.isInteger(start) || start < 0) return { kind: "invalid" };
  if (start >= size) return { kind: "unsatisfiable" };

  if (endRaw === undefined || endRaw === "") {
    return { kind: "ok", start, end: size - 1 };
  }
  const end = Number(endRaw);
  if (!Number.isInteger(end) || end < start) return { kind: "invalid" };
  return { kind: "ok", start, end: Math.min(end, size - 1) };
}

function nodeStreamToWeb(
  stream: ReturnType<typeof createReadStream>
): ReadableStream<Uint8Array> {
  return Readable.toWeb(stream) as ReadableStream<Uint8Array>;
}

/**
 * Build a Response for a local media file with Range support.
 */
export function serveLocalMedia(input: ServeLocalMediaInput): Response {
  let absPath: string;
  try {
    const relative = decodeSegments(input.pathSegments);
    absPath = resolveLocalMediaAbsolutePath(relative, input.deps);
  } catch (err) {
    if (err instanceof LocalMediaStorageError) {
      if (err.code === "path_outside_media_root") {
        return new Response("Not Found", { status: 404 });
      }
      return new Response("Not Found", { status: 404 });
    }
    return new Response("Not Found", { status: 404 });
  }

  if (!existsSync(absPath)) {
    return new Response("Not Found", { status: 404 });
  }

  let stat;
  try {
    stat = statSync(absPath);
  } catch {
    return new Response("Not Found", { status: 404 });
  }
  if (!stat.isFile()) {
    return new Response("Not Found", { status: 404 });
  }

  const size = stat.size;
  const mime = mimeTypeFromLocalPath(absPath);
  const range = parseBytesRange(input.rangeHeader, size);

  if (range.kind === "invalid") {
    return new Response("Invalid Range", {
      status: 416,
      headers: {
        "Content-Range": `bytes */${size}`,
        "Accept-Ranges": "bytes",
      },
    });
  }
  if (range.kind === "unsatisfiable") {
    return new Response("Range Not Satisfiable", {
      status: 416,
      headers: {
        "Content-Range": `bytes */${size}`,
        "Accept-Ranges": "bytes",
      },
    });
  }

  if (range.kind === "none") {
    const headers = new Headers({
      "Content-Type": mime,
      "Content-Length": String(size),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
    });
    if (input.method === "HEAD") {
      return new Response(null, { status: 200, headers });
    }
    const stream = createReadStream(absPath);
    return new Response(nodeStreamToWeb(stream), { status: 200, headers });
  }

  const { start, end } = range;
  const chunkSize = end - start + 1;
  const headers = new Headers({
    "Content-Type": mime,
    "Content-Length": String(chunkSize),
    "Content-Range": `bytes ${start}-${end}/${size}`,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
  });
  if (input.method === "HEAD") {
    return new Response(null, { status: 206, headers });
  }
  const stream = createReadStream(absPath, { start, end });
  return new Response(nodeStreamToWeb(stream), { status: 206, headers });
}
