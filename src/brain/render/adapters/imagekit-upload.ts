import {
  requireImageKitConfig,
  type ImageKitConfigResolved,
} from "../config/image-provider-config";
import type { GenericRenderRequest } from "../contracts";
import { extensionForMime } from "./image-bytes";
import type { GeneratedImageMedia } from "./gemini-image-generate";
import type { MediaStorageProvider } from "../media-storage.types";
import {
  sanitizeImageKitPathSegment,
  uploadBytesToImageKit,
} from "./imagekit-core";

export type StoredImageAsset = {
  assetRef: string;
  assetUrl: string;
  storageProvider: MediaStorageProvider;
  storageFileId: string;
  filePath: string;
  mimeType: string;
  width?: number;
  height?: number;
  bytes: number;
  durationMs: number;
};

export type ImageKitUploadDeps = {
  config?: ImageKitConfigResolved;
  /** Test injection — bypasses network. */
  upload?: (input: {
    fileName: string;
    folder: string;
    bytes: Buffer;
    mimeType: string;
  }) => Promise<{
    fileId: string;
    url: string;
    filePath: string;
  }>;
};

export function buildImageKitObjectPath(request: GenericRenderRequest): {
  folder: string;
  fileName: string;
} {
  const atomId = sanitizeImageKitPathSegment(request.source.atomId);
  const sceneId = sanitizeImageKitPathSegment(request.source.sceneId);
  const hashPrefix = request.promptHash.slice(0, 12);
  const jobSuffix = sanitizeImageKitPathSegment(request.requestId).slice(-12);
  const folder = `marketmonth/atoms/${atomId}/youtube-short/scenes/${sceneId}`;
  const fileName = `${hashPrefix}-${jobSuffix}.png`;
  return { folder, fileName };
}

/**
 * Upload generated media bytes to ImageKit. Channel-independent.
 */
export async function uploadGeneratedImageToImageKit(
  request: GenericRenderRequest,
  media: GeneratedImageMedia,
  deps: ImageKitUploadDeps = {}
): Promise<StoredImageAsset> {
  const started = Date.now();
  const config = deps.config ?? requireImageKitConfig();
  const { folder, fileName: baseName } = buildImageKitObjectPath(request);
  const fileName = baseName.replace(
    /\.png$/i,
    `.${extensionForMime(media.mimeType)}`
  );

  const uploaded = await uploadBytesToImageKit({
    config,
    fileName,
    folder,
    bytes: media.bytes,
    mimeType: media.mimeType,
    timeoutMs: 60_000,
    assetLabel: "Image",
    upload: deps.upload,
  });

  return {
    assetRef: `imagekit://${uploaded.fileId}`,
    assetUrl: uploaded.url,
    storageProvider: "imagekit",
    storageFileId: uploaded.fileId,
    filePath: uploaded.filePath,
    mimeType: media.mimeType,
    width: media.width,
    height: media.height,
    bytes: media.bytes.length,
    durationMs: Date.now() - started,
  };
}
