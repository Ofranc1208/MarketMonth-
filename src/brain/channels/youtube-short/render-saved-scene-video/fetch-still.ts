import {
  downloadMediaUrl,
  guessImageMimeFromUrl,
} from "@/brain/render/adapters/download-media-url";

export async function defaultFetchStill(url: string): Promise<{
  bytes: Buffer;
  mimeType: string;
}> {
  const media = await downloadMediaUrl(url, "still");
  const mime =
    media.mimeType !== "application/octet-stream"
      ? media.mimeType
      : guessImageMimeFromUrl(url);
  return {
    bytes: media.bytes,
    mimeType: mime,
  };
}
