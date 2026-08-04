import type { MediaStorageProvider } from "../media-storage.types";
import {
  deleteImageKitFile,
  sanitizeImageKitPathSegment,
  uploadBytesToImageKit,
} from "./imagekit-core";

export type StoredVideoAsset = {
  assetRef: string;
  assetUrl: string;
  storageProvider: MediaStorageProvider;
  storageFileId: string;
  mimeType: string;
  bytes: number;
};

/**
 * Best-effort delete of a previously uploaded scene video file.
 * Failures are swallowed by callers — clear must still omit bundle video.
 */
export async function deleteSceneVideoFromImageKit(
  storageFileId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  return deleteImageKitFile(storageFileId);
}

/** Upload scene video bytes to ImageKit under the Short scene folder. */
export async function uploadSceneVideoToImageKit(input: {
  atomId: string;
  sceneId: string;
  bytes: Buffer;
  mimeType: string;
}): Promise<StoredVideoAsset> {
  const atomId = sanitizeImageKitPathSegment(input.atomId);
  const sceneId = sanitizeImageKitPathSegment(input.sceneId);
  const folder = `marketmonth/atoms/${atomId}/youtube-short/scenes/${sceneId}/video`;
  const mime = input.mimeType.toLowerCase();
  const ext = mime.includes("webm") ? "webm" : "mp4";
  const fileName = `video-${Date.now()}.${ext}`;
  const uploaded = await uploadBytesToImageKit({
    fileName,
    folder,
    bytes: input.bytes,
    mimeType: input.mimeType,
    timeoutMs: 120_000,
    assetLabel: "Video",
  });
  return {
    assetRef: `imagekit://${uploaded.fileId}`,
    assetUrl: uploaded.url,
    storageProvider: "imagekit",
    storageFileId: uploaded.fileId,
    mimeType: input.mimeType,
    bytes: input.bytes.length,
  };
}
