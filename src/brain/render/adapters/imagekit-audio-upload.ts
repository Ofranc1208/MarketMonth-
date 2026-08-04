import type { MediaStorageProvider } from "../media-storage.types";
import {
  deleteImageKitFile,
  sanitizeImageKitPathSegment,
  uploadBytesToImageKit,
} from "./imagekit-core";

export type StoredAudioAsset = {
  assetRef: string;
  assetUrl: string;
  storageProvider: MediaStorageProvider;
  storageFileId: string;
  mimeType: string;
  bytes: number;
};

/**
 * Best-effort delete of a previously uploaded voice file.
 * Failures are swallowed by callers — clear must still omit bundle voice.
 */
export async function deleteSceneVoiceFromImageKit(
  storageFileId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  return deleteImageKitFile(storageFileId);
}

/** Upload scene voice bytes to ImageKit under the Short scene folder. */
export async function uploadSceneVoiceToImageKit(input: {
  atomId: string;
  sceneId: string;
  bytes: Buffer;
  mimeType: string;
}): Promise<StoredAudioAsset> {
  const atomId = sanitizeImageKitPathSegment(input.atomId);
  const sceneId = sanitizeImageKitPathSegment(input.sceneId);
  const folder = `marketmonth/atoms/${atomId}/youtube-short/scenes/${sceneId}/voice`;
  const mime = input.mimeType.toLowerCase();
  const ext = mime.includes("wav")
    ? "wav"
    : mime.includes("ogg")
      ? "ogg"
      : "mp3";
  const fileName = `voice-${Date.now()}.${ext}`;
  const uploaded = await uploadBytesToImageKit({
    fileName,
    folder,
    bytes: input.bytes,
    mimeType: input.mimeType,
    timeoutMs: 60_000,
    assetLabel: "Audio",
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
