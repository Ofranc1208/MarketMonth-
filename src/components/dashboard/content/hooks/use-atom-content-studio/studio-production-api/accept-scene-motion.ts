import type { ContentProductionBundle } from "@/brain/content-studio";

export type AcceptSceneMotionResult =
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

export async function acceptSavedSceneMotionRequest(input: {
  atomId: string;
  sceneId: string;
  accepted: boolean;
}): Promise<AcceptSceneMotionResult> {
  const res = await fetch("/api/brain/content/production/accept-scene-motion", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      atomId: input.atomId,
      sceneId: input.sceneId,
      formatId: "youtube_short",
      accepted: input.accepted,
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    bundle?: ContentProductionBundle;
    message?: string;
  };
  if (!res.ok || !data.ok || !data.bundle) {
    return {
      ok: false,
      error: data.error ?? "Could not update the motion clip acceptance",
      bundle: data.bundle,
    };
  }
  return {
    ok: true,
    bundle: data.bundle,
    message: data.message ?? "Motion clip acceptance updated",
  };
}
