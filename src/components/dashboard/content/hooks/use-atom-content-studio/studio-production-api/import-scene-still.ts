import type { ContentProductionBundle } from "@/brain/content-studio";

export type ImportSceneStillResult =
  | {
      ok: true;
      bundle: ContentProductionBundle;
      message: string;
    }
  | {
      ok: false;
      error: string;
      bundle?: ContentProductionBundle;
    };

/** Upload an operator still for a saved Short scene (no Gemini). */
export async function importSavedSceneStillRequest(input: {
  atomId: string;
  sceneId: string;
  file: File;
}): Promise<ImportSceneStillResult> {
  const body = new FormData();
  body.set("atomId", input.atomId);
  body.set("sceneId", input.sceneId);
  body.set("formatId", "youtube_short");
  body.set("file", input.file);

  const res = await fetch("/api/brain/content/production/import-scene-still", {
    method: "POST",
    body,
  });
  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    bundle?: ContentProductionBundle;
    message?: string;
  };
  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.error ?? "Could not upload scene image",
      bundle: data.bundle,
    };
  }
  if (!data.bundle) {
    return { ok: false, error: "Could not upload scene image" };
  }
  return {
    ok: true,
    bundle: data.bundle,
    message: data.message ?? "Image uploaded",
  };
}
