/** Sole media storage provider for MarketMonth. */
export type MediaStorageProvider = "local";

/** Common shape returned by local media uploads. */
export type StoredMediaAsset = {
  assetRef: string;
  assetUrl: string;
  storageProvider: MediaStorageProvider;
  storageFileId: string;
  mimeType: string;
  bytes: number;
  /** Relative path under MM_MEDIA_ROOT when available. */
  filePath?: string;
};

export type StoredImageAsset = StoredMediaAsset & {
  filePath: string;
  width?: number;
  height?: number;
  durationMs: number;
};

export type StoredAudioAsset = StoredMediaAsset;

export type StoredVideoAsset = StoredMediaAsset;
