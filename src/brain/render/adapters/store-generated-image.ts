import type { GenericRenderRequest } from "../contracts";
import type { StoredImageAsset } from "../media-storage.types";
import type { GeneratedImageMedia } from "./gemini-image-generate";
import { extensionForMime } from "./image-bytes";
import {
  sanitizeMediaPathSegment,
  uploadBytesToLocalMedia,
  type LocalMediaStorageDeps,
} from "./local-media-storage";

export type MediaUploadDeps = LocalMediaStorageDeps;

export function buildMediaObjectPath(request: GenericRenderRequest): {
  folder: string;
  fileName: string;
} {
  const atomId = sanitizeMediaPathSegment(request.source.atomId);
  const sceneId = sanitizeMediaPathSegment(request.source.sceneId);
  const hashPrefix = request.promptHash.slice(0, 12);
  const jobSuffix = sanitizeMediaPathSegment(request.requestId).slice(-12);
  const folder = `atoms/${atomId}/youtube-short/scenes/${sceneId}`;
  const fileName = `${hashPrefix}-${jobSuffix}.png`;
  return { folder, fileName };
}

/**
 * Store a generated still image under MM_MEDIA_ROOT.
 */
export async function uploadGeneratedImage(
  request: GenericRenderRequest,
  media: GeneratedImageMedia,
  deps: MediaUploadDeps = {}
): Promise<StoredImageAsset> {
  const started = Date.now();
  const { folder, fileName: baseName } = buildMediaObjectPath(request);
  const fileName = baseName.replace(
    /\.png$/i,
    `.${extensionForMime(media.mimeType)}`
  );

  const stored = await uploadBytesToLocalMedia(
    {
      folder,
      fileName,
      bytes: media.bytes,
      mimeType: media.mimeType,
    },
    deps
  );

  return {
    ...stored,
    filePath: stored.filePath ?? stored.storageFileId,
    width: media.width,
    height: media.height,
    durationMs: Date.now() - started,
  };
}
