import type { ContentProductionBundle } from "@/brain/content-studio";
import type { SceneVideoState } from "@/brain/channels/youtube-short/scene-video-state";

export type RenderSceneVideoResult =
  | {
      ok: true;
      bundle: ContentProductionBundle;
      message: string;
      durationVerified: boolean;
      accepted?: boolean;
      video?: SceneVideoState;
    }
  | {
      ok: false;
      error: string;
      bundle?: ContentProductionBundle;
    };

export type PollSceneVideoResult = RenderSceneVideoResult;

/** Generate image-to-video for a saved Short scene still + visualPrompt. */
export async function renderSavedSceneVideoRequest(input: {
  atomId: string;
  sceneId: string;
  videoProvider?: string;
}): Promise<RenderSceneVideoResult> {
  const res = await fetch("/api/brain/content/production/render-scene-video", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      atomId: input.atomId,
      formatId: "youtube_short",
      sceneId: input.sceneId,
      ...(input.videoProvider ? { videoProvider: input.videoProvider } : {}),
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    bundle?: ContentProductionBundle;
    message?: string;
    durationVerified?: boolean;
    accepted?: boolean;
    video?: SceneVideoState;
  };
  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.error ?? "Could not generate scene video",
      bundle: data.bundle,
    };
  }
  if (!data.bundle) {
    return { ok: false, error: "Could not generate scene video" };
  }
  return {
    ok: true,
    bundle: data.bundle,
    message: data.message ?? "Video generated",
    durationVerified: Boolean(data.durationVerified),
    accepted: Boolean(data.accepted) || res.status === 202,
    video: data.video,
  };
}

export async function pollSavedSceneVideoRequest(input: {
  atomId: string;
  sceneId: string;
}): Promise<PollSceneVideoResult> {
  const params = new URLSearchParams({
    atomId: input.atomId,
    sceneId: input.sceneId,
    formatId: "youtube_short",
  });
  const res = await fetch(
    `/api/brain/content/production/render-scene-video?${params.toString()}`
  );
  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    bundle?: ContentProductionBundle;
    message?: string;
    durationVerified?: boolean;
    video?: SceneVideoState;
  };
  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.error ?? "Could not poll scene video",
      bundle: data.bundle,
    };
  }
  if (!data.bundle) {
    return { ok: false, error: "Could not poll scene video" };
  }
  return {
    ok: true,
    bundle: data.bundle,
    message: data.message ?? "Video generation is running",
    durationVerified: Boolean(data.durationVerified),
    video: data.video,
  };
}

export async function stopGpuRequest(atomId: string): Promise<
  { ok: true; message: string } | { ok: false; error: string }
> {
  const res = await fetch("/api/brain/content/production/stop-gpu", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ atomId }),
  });
  const data = (await res.json()) as { ok: boolean; error?: string; message?: string };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error ?? "Could not stop GPU" };
  }
  return { ok: true, message: data.message ?? "GPU stop requested" };
}

export async function fetchDefaultVideoEngine(): Promise<"veo" | "runpod-comfy"> {
  try {
    const res = await fetch("/api/brain/content/production/video-engine");
    const data = (await res.json()) as { defaultProvider?: string };
    if (data.defaultProvider === "veo" || data.defaultProvider === "runpod-comfy") {
      return data.defaultProvider;
    }
  } catch {
    /* keep H3-first default */
  }
  return "runpod-comfy";
}
