import type { StoredVideoAsset } from "../media-storage.types";
import {
  deleteLocalMediaFile,
  sanitizeMediaPathSegment,
  uploadBytesToLocalMedia,
  type LocalMediaStorageDeps,
} from "./local-media-storage";

export async function deleteFinalShort(
  storageFileId: string,
  deps: LocalMediaStorageDeps = {}
): Promise<{ ok: true } | { ok: false; error: string }> {
  return deleteLocalMediaFile(storageFileId, deps);
}

/** Upload final Short MP4 under atoms/.../final/. */
export async function uploadFinalShort(input: {
  atomId: string;
  bytes: Buffer;
  mimeType: string;
  deps?: LocalMediaStorageDeps;
}): Promise<StoredVideoAsset> {
  const atomId = sanitizeMediaPathSegment(input.atomId);
  const folder = `atoms/${atomId}/youtube-short/final`;
  const fileName = `final-short-${Date.now()}.mp4`;
  return uploadBytesToLocalMedia(
    {
      fileName,
      folder,
      bytes: input.bytes,
      mimeType: input.mimeType || "video/mp4",
    },
    input.deps
  );
}
