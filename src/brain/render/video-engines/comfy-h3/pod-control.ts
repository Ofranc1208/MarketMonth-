export type RunPodDesiredState = "RUNNING" | "EXITED" | "UNKNOWN";

export type RunPodPodStatus = {
  desired: RunPodDesiredState;
  raw: string;
};

export class RunPodControlError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable = true) {
    super(message);
    this.name = "RunPodControlError";
    this.code = code;
    this.retryable = retryable;
  }
}

export function resolveRunPodConfig(): { podId: string; apiKey: string } {
  const podId = process.env.RUNPOD_POD_ID?.trim() ?? "";
  const apiKey = process.env.RUNPOD_API_KEY?.trim() ?? "";
  if (!podId) {
    throw new RunPodControlError(
      "short_video.runpod_pod_id_missing",
      "RUNPOD_POD_ID is required to check or stop the GPU",
      false
    );
  }
  if (!apiKey) {
    throw new RunPodControlError(
      "short_video.runpod_api_key_missing",
      "RUNPOD_API_KEY is required to check or stop the GPU",
      false
    );
  }
  return { podId, apiKey };
}

function normalizeState(raw: string): RunPodDesiredState {
  const upper = raw.trim().toUpperCase();
  if (upper.includes("RUN")) return "RUNNING";
  if (
    upper.includes("EXIT") ||
    upper.includes("STOP") ||
    upper === "EXITED"
  ) {
    return "EXITED";
  }
  return "UNKNOWN";
}

export async function getPodStatus(
  fetchImpl: typeof fetch = fetch
): Promise<RunPodPodStatus> {
  const { podId, apiKey } = resolveRunPodConfig();
  const res = await fetchImpl(`https://rest.runpod.io/v1/pods/${podId}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new RunPodControlError(
      "short_video.runpod_status_failed",
      `RunPod status failed (${res.status})`,
      true
    );
  }
  const data = (await res.json()) as {
    desiredStatus?: string;
    desired_status?: string;
    status?: string;
  };
  const raw = data.desiredStatus ?? data.desired_status ?? data.status ?? "";
  return { desired: normalizeState(raw), raw };
}

export async function stopPod(
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; podId: string }> {
  const { podId, apiKey } = resolveRunPodConfig();
  const res = await fetchImpl(
    `https://rest.runpod.io/v1/pods/${podId}/stop`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15_000),
    }
  );
  if (!res.ok && res.status !== 409) {
    const text = await res.text().catch(() => "");
    throw new RunPodControlError(
      "short_video.runpod_stop_failed",
      text.slice(0, 240) || `RunPod stop failed (${res.status})`,
      true
    );
  }
  return { ok: true, podId };
}

export async function startPod(
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; podId: string }> {
  const { podId, apiKey } = resolveRunPodConfig();
  const res = await fetchImpl(
    `https://rest.runpod.io/v1/pods/${podId}/start`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15_000),
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new RunPodControlError(
      "short_video.runpod_start_failed",
      text.slice(0, 240) ||
        "GPU unavailable — try again. RunPod may have no capacity.",
      true
    );
  }
  return { ok: true, podId };
}
