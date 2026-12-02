import { statSync } from "node:fs";

import { resolveManagedMediaPath } from "@/brain/render/adapters/download-media-url";

export async function assertUploadedUrlRetrievable(
  url: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const localPath = resolveManagedMediaPath(url);
  if (localPath) {
    try {
      const stat = statSync(localPath);
      if (stat.isFile() && stat.size > 0) return { ok: true };
    } catch {
      /* The public URL is checked below when the local file is missing. */
    }
  }

  try {
    const head = await fetch(url, { method: "HEAD" });
    if (head.ok) return { ok: true };
    const ranged = await fetch(url, {
      headers: { Range: "bytes=0-1023" },
    });
    if (ranged.ok || ranged.status === 206) return { ok: true };
    return {
      ok: false,
      error: `Uploaded Final Short URL not retrievable (${ranged.status})`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Uploaded Final Short URL check failed: ${err.message}`
          : "Uploaded Final Short URL check failed",
    };
  }
}
