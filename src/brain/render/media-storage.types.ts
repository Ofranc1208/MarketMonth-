/** Shared media storage provider ids. */
export type MediaStorageProvider = "imagekit" | "local";

/** Common shape returned by ImageKit and local media uploads. */
export type StoredMediaAsset = {
  assetRef: string;
  assetUrl: string;
  storageProvider: MediaStorageProvider;
  storageFileId: string;
  mimeType: string;
  bytes: number;
  /** Relative or provider path when available. */
  filePath?: string;
};
