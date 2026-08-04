import type { StoredAudioAsset } from "../media-storage.types";
import {
  deleteLocalMediaFile,
  sanitizeMediaPathSegment,
  uploadBytesToLocalMedia,
  type LocalMediaStorageDeps,
} from "./local-media-storage";

export async function deleteSceneVoice(
  storageFileId: string,
  deps: LocalMediaStorageDeps = {}
): Promise<{ ok: true } | { ok: false; error: string }> {
  return deleteLocalMediaFile(storageFileId, deps);
}

/** Upload scene voice bytes under atoms/.../voice/. */
export async function uploadSceneVoice(input: {
  atomId: string;
  sceneId: string;
  bytes: Buffer;
  mimeType: string;
  deps?: LocalMediaStorageDeps;
}): Promise<StoredAudioAsset> {
  const atomId = sanitizeMediaPathSegment(input.atomId);
  const sceneId = sanitizeMediaPathSegment(input.sceneId);
  const folder = `atoms/${atomId}/youtube-short/scenes/${sceneId}/voice`;
  const mime = input.mimeType.toLowerCase();
  // Local store allowlist is WAV; map common TTS outputs to .wav filename when needed.
  const ext = mime.includes("wav") ? "wav" : "wav";
  const fileName = `voice-${Date.now()}.${ext}`;
  return uploadBytesToLocalMedia(
    {
      fileName,
      folder,
      bytes: input.bytes,
      mimeType: mime.includes("wav") ? "audio/wav" : input.mimeType,
    },
    input.deps
  );
}
