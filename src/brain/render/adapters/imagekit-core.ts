import {
  ImageConfigError,
  requireImageKitConfig,
  type ImageKitConfigResolved,
} from "../config/image-provider-config";
import { ImageBytesError } from "./image-bytes";

export type ImageKitUploadCoreResult = {
  fileId: string;
  url: string;
  filePath: string;
};

export type ImageKitUploadCoreInput = {
  fileName: string;
  folder: string;
  bytes: Buffer;
  mimeType: string;
  /** Override resolved config (tests). */
  config?: ImageKitConfigResolved;
  /** Upload timeout; default 60s (images/audio), use 120s for video. */
  timeoutMs?: number;
  /** Label in error messages ("Image", "Audio", "Video", …). */
  assetLabel?: string;
  /** Test injection — bypasses network. */
  upload?: (input: {
    fileName: string;
    folder: string;
    bytes: Buffer;
    mimeType: string;
  }) => Promise<{
    fileId: string;
    url: string;
    filePath?: string;
  }>;
};

export function sanitizeImageKitPathSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
}

async function defaultUpload(input: {
  config: ImageKitConfigResolved;
  fileName: string;
  folder: string;
  bytes: Buffer;
  mimeType: string;
  timeoutMs: number;
  assetLabel: string;
}): Promise<ImageKitUploadCoreResult> {
  const form = new FormData();
  const blob = new Blob([new Uint8Array(input.bytes)], {
    type: input.mimeType,
  });
  form.append("file", blob, input.fileName);
  form.append("fileName", input.fileName);
  form.append("folder", input.folder);
  form.append("useUniqueFileName", "true");

  const auth = Buffer.from(`${input.config.privateKey}:`).toString("base64");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);
  const label = input.assetLabel;
  try {
    const res = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
      },
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) {
      const status = res.status;
      if (status === 401 || status === 403) {
        throw new ImageBytesError(
          "image_storage_upload_failed",
          `${label} storage authentication failed`,
          false
        );
      }
      if (status === 429) {
        throw new ImageBytesError(
          "image_storage_upload_failed",
          `${label} storage rate limited`,
          true
        );
      }
      throw new ImageBytesError(
        "image_storage_upload_failed",
        `${label} storage upload failed (${status})`,
        true
      );
    }
    const data = (await res.json()) as {
      fileId?: string;
      url?: string;
      filePath?: string;
    };
    if (!data.fileId || !data.url) {
      throw new ImageBytesError(
        "image_storage_upload_failed",
        `${label} storage returned incomplete upload result`,
        true
      );
    }
    return {
      fileId: data.fileId,
      url: data.url,
      filePath: data.filePath ?? `${input.folder}/${input.fileName}`,
    };
  } catch (err) {
    if (err instanceof ImageBytesError || err instanceof ImageConfigError) {
      throw err;
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new ImageBytesError(
        "image_storage_timeout",
        `${label} storage upload timed out`,
        true
      );
    }
    throw new ImageBytesError(
      "image_storage_upload_failed",
      `${label} storage upload failed`,
      true
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Shared ImageKit binary upload. Channel-independent; wrappers supply folder/name.
 */
export async function uploadBytesToImageKit(
  input: ImageKitUploadCoreInput
): Promise<ImageKitUploadCoreResult> {
  const config = input.config ?? requireImageKitConfig();
  const assetLabel = input.assetLabel ?? "Media";
  const timeoutMs = input.timeoutMs ?? 60_000;

  try {
    if (input.upload) {
      const uploaded = await input.upload({
        fileName: input.fileName,
        folder: input.folder,
        bytes: input.bytes,
        mimeType: input.mimeType,
      });
      return {
        fileId: uploaded.fileId,
        url: uploaded.url,
        filePath: uploaded.filePath ?? `${input.folder}/${input.fileName}`,
      };
    }
    return await defaultUpload({
      config,
      fileName: input.fileName,
      folder: input.folder,
      bytes: input.bytes,
      mimeType: input.mimeType,
      timeoutMs,
      assetLabel,
    });
  } catch (err) {
    if (err instanceof ImageBytesError || err instanceof ImageConfigError) {
      throw err;
    }
    throw new ImageBytesError(
      "image_storage_upload_failed",
      `${assetLabel} storage upload failed`,
      true
    );
  }
}

/**
 * Best-effort delete of an ImageKit file by id.
 * Callers may swallow failures — bundle clear must still omit the asset.
 */
export async function deleteImageKitFile(
  storageFileId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const fileId = storageFileId.trim();
  if (!fileId) {
    return { ok: false, error: "storageFileId is required" };
  }
  try {
    const config = requireImageKitConfig();
    const auth = Buffer.from(`${config.privateKey}:`).toString("base64");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await fetch(
        `https://api.imagekit.io/v1/files/${encodeURIComponent(fileId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Basic ${auth}` },
          signal: controller.signal,
        }
      );
      if (!res.ok && res.status !== 404) {
        return {
          ok: false,
          error: `ImageKit delete failed (${res.status})`,
        };
      }
      return { ok: true };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message.slice(0, 200) : "ImageKit delete failed";
    return { ok: false, error: message };
  }
}
