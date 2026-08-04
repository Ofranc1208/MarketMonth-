import type { StoredVideoAsset } from "../media-storage.types";
import {
  deleteLocalMediaFile,
  sanitizeMediaPathSegment,
  uploadBytesToLocalMedia,
  type LocalMediaStorageDeps,
} from "./local-media-storage";

export async function deleteSceneComposedVideo(
  storageFileId: string,
  deps: LocalMediaStorageDeps = {}
): Promise<{ ok: true } | { ok: false; error: string }> {
  return deleteLocalMediaFile(storageFileId, deps);
}

/** Upload composed scene MP4 under atoms/.../composed/. */
export async function uploadSceneComposedVideo(input: {
  atomId: string;
  sceneId: string;
  bytes: Buffer;
  mimeType: string;
  deps?: LocalMediaStorageDeps;
}): Promise<StoredVideoAsset> {
  const atomId = sanitizeMediaPathSegment(input.atomId);
  const sceneId = sanitizeMediaPathSegment(input.sceneId);
  const folder = `atoms/${atomId}/youtube-short/scenes/${sceneId}/composed`;
  const fileName = `composed-${Date.now()}.mp4`;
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
