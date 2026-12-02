import { loadLatestProductionBundle } from "@/brain/content-studio/bundle-store";
import { stopPod } from "@/brain/render/video-engines/comfy-h3/pod-control";

export type StopRunpodGpuResult =
  | { ok: true; status: number; message: string; podId: string }
  | { ok: false; status: number; error: string; code: string };

export type StopRunpodGpuDeps = {
  /** Test seam — defaults to the real RunPod REST call. */
  stopPod?: typeof stopPod;
};

export async function stopRunpodGpuForAtom(
  atomId: string,
  deps: StopRunpodGpuDeps = {}
): Promise<StopRunpodGpuResult> {
  const stopPodImpl = deps.stopPod ?? stopPod;
  const latest = loadLatestProductionBundle(atomId);
  const short = latest?.packages.find((p) => p.formatId === "youtube_short");
  const running = short?.scenes.some(
    (s) => "video" in s && s.video?.status === "running"
  );
  if (running) {
    return {
      ok: false,
      status: 409,
      error: "A scene video is still running. Wait or let it finish before stopping the GPU.",
      code: "short_video.gpu_busy",
    };
  }
  try {
    const stopped = await stopPodImpl();
    return {
      ok: true,
      status: 200,
      message: "GPU stop requested",
      podId: stopped.podId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not stop GPU";
    // RunPod reports a stale / deleted RUNPOD_POD_ID as "does not exist".
    // Nothing is running and nothing is billing, so this is a successful no-op —
    // surfacing it as an error confuses operators who only switched to Veo.
    if (/does not exist/i.test(message)) {
      return {
        ok: true,
        status: 200,
        message: "No RunPod GPU to stop (pod not found — already off)",
        podId: "",
      };
    }
    return {
      ok: false,
      status: 502,
      error: message,
      code: "short_video.runpod_stop_failed",
    };
  }
}
