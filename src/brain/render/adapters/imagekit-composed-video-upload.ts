import {
  deleteImageKitFile,
  sanitizeImageKitPathSegment,
  uploadBytesToImageKit,
} from "./imagekit-core";
import type { StoredVideoAsset } from "./imagekit-video-upload";

/**
 * Best-effort delete of a previously uploaded composed scene MP4.
 * Failures are swallowed by callers — clear must still omit bundle composedVideo.
 */
export async function deleteSceneComposedVideoFromImageKit(
  storageFileId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  return deleteImageKitFile(storageFileId);
}

/** Upload composed scene MP4 under a dedicated folder (not Veo /video). */
export async function uploadSceneComposedVideoToImageKit(input: {
  atomId: string;
  sceneId: string;
  bytes: Buffer;
  mimeType: string;
}): Promise<StoredVideoAsset> {
  const atomId = sanitizeImageKitPathSegment(input.atomId);
  const sceneId = sanitizeImageKitPathSegment(input.sceneId);
  const folder = `marketmonth/atoms/${atomId}/youtube-short/scenes/${sceneId}/composed`;
  const fileName = `composed-${Date.now()}.mp4`;
  const uploaded = await uploadBytesToImageKit({
    fileName,
    folder,
    bytes: input.bytes,
    mimeType: input.mimeType || "video/mp4",
    timeoutMs: 120_000,
    assetLabel: "Composed video",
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
