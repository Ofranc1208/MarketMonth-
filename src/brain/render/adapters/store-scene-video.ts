import type { StoredVideoAsset } from "../media-storage.types";
import {
  deleteLocalMediaFile,
  sanitizeMediaPathSegment,
  uploadBytesToLocalMedia,
  type LocalMediaStorageDeps,
} from "./local-media-storage";

export async function deleteSceneVideo(
  storageFileId: string,
  deps: LocalMediaStorageDeps = {}
): Promise<{ ok: true } | { ok: false; error: string }> {
  return deleteLocalMediaFile(storageFileId, deps);
}

/** Upload scene motion MP4 under atoms/.../video/. */
export async function uploadSceneVideo(input: {
  atomId: string;
  sceneId: string;
  bytes: Buffer;
  mimeType: string;
  deps?: LocalMediaStorageDeps;
}): Promise<StoredVideoAsset> {
  const atomId = sanitizeMediaPathSegment(input.atomId);
  const sceneId = sanitizeMediaPathSegment(input.sceneId);
  const folder = `atoms/${atomId}/youtube-short/scenes/${sceneId}/video`;
  const mime = (input.mimeType || "video/mp4").toLowerCase();
  const fileName = `video-${Date.now()}.mp4`;
  return uploadBytesToLocalMedia(
    {
      fileName,
      folder,
      bytes: input.bytes,
      mimeType: mime.includes("mp4") ? "video/mp4" : input.mimeType || "video/mp4",
    },
    input.deps
  );
}

/** Untrimmed provider MP4 beside the duration-limited preview file. */
export async function uploadSceneVideoSource(input: {
  processed: StoredVideoAsset;
  bytes: Buffer;
  mimeType: string;
  deps?: LocalMediaStorageDeps;
}): Promise<StoredVideoAsset> {
  const parts = input.processed.storageFileId.split("/");
  const processedName = parts.pop() || "video.mp4";
  const folder = parts.join("/");
  const stem = processedName.replace(/\.mp4$/i, "");
  return uploadBytesToLocalMedia(
    {
      fileName: `${stem}-source.mp4`,
      folder,
      bytes: input.bytes,
      mimeType: "video/mp4",
    },
    input.deps
  );
}
