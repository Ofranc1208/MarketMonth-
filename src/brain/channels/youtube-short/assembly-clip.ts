import type { SceneCard } from "@/brain/content-studio/schemas/format-package";

import { isAssetCurrent } from "./asset-stale-rules";

export type AssemblyClip = {
  url: string;
  /** Stable id for the assembly fingerprint. */
  assetId: string;
  status: string;
};

type ClipAsset = {
  status?: string;
  assetUrl?: string;
  assetRef?: string;
  storageFileId?: string;
};

function clipFrom(asset: ClipAsset | null | undefined): AssemblyClip | null {
  const url = asset?.assetUrl?.trim() || "";
  if (!isAssetCurrent(asset?.status) || !url) return null;
  return {
    url,
    assetId:
      asset?.assetRef?.trim() || asset?.storageFileId?.trim() || url,
    status: asset?.status ?? "succeeded",
  };
}

/**
 * The MP4 that belongs in the final Short.
 * A current scene video (generated motion or an uploaded MP4) is the clip.
 * A composed scene file is used only when the scene has no video of its own.
 */
export function assemblyClipForScene(scene: SceneCard): AssemblyClip | null {
  return clipFrom(scene.video) ?? clipFrom(scene.composedVideo);
}
