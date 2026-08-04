import {
  deleteImageKitFile,
  sanitizeImageKitPathSegment,
  uploadBytesToImageKit,
} from "./imagekit-core";
import type { StoredVideoAsset } from "./imagekit-video-upload";

/**
 * Best-effort delete of a previously uploaded final Short MP4.
 * Failures are swallowed by callers — clear must still omit package finalShort.
 */
export async function deleteFinalShortFromImageKit(
  storageFileId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  return deleteImageKitFile(storageFileId);
}

export async function uploadFinalShortToImageKit(input: {
  atomId: string;
  bytes: Buffer;
  mimeType: string;
}): Promise<StoredVideoAsset> {
  const atomId = sanitizeImageKitPathSegment(input.atomId);
  const folder = `marketmonth/atoms/${atomId}/youtube-short/final`;
  const fileName = `final-short-${Date.now()}.mp4`;
  const uploaded = await uploadBytesToImageKit({
    fileName,
    folder,
    bytes: input.bytes,
    mimeType: input.mimeType || "video/mp4",
    timeoutMs: 120_000,
    assetLabel: "Final Short",
  });
  return {
    assetRef: `imagekit://${uploaded.fileId}`,
    assetUrl: uploaded.url,
    storageProvider: "imagekit",
    storageFileId: uploaded.fileId,
    mimeType: input.mimeType || "video/mp4",
    bytes: input.bytes.length,
  };
}
