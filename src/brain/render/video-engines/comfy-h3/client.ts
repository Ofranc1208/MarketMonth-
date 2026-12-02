export type ComfySystemStats = {
  system?: {
    comfyui_version?: string;
    python_version?: string;
    pytorch_version?: string;
  };
  devices?: Array<{ name?: string; type?: string }>;
};

export type ComfyHistoryEntry = {
  status?: { status_str?: string; completed?: boolean };
  outputs?: Record<
    string,
    { gifs?: ComfyViewFile[]; videos?: ComfyViewFile[] }
  >;
};

export type ComfyViewFile = {
  filename?: string;
  subfolder?: string;
  type?: string;
};

export type ComfyClientDeps = {
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
};

export class ComfyClientError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable = true) {
    super(message);
    this.name = "ComfyClientError";
    this.code = code;
    this.retryable = retryable;
  }
}

export function resolveComfyBaseUrl(): string {
  const raw = process.env.RUNPOD_COMFY_URL?.trim() ?? "";
  if (!raw) {
    throw new ComfyClientError(
      "short_video.comfy_url_missing",
      "RUNPOD_COMFY_URL is required (SSH tunnel: http://127.0.0.1:8188)",
      false
    );
  }
  return raw.replace(/\/+$/, "");
}

function classifyFetchFailure(err: unknown, baseUrl: string): ComfyClientError {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  const isLocal =
    baseUrl.includes("127.0.0.1") || baseUrl.includes("localhost");
  if (
    lower.includes("econnrefused") ||
    lower.includes("fetch failed") ||
    lower.includes("connect")
  ) {
    if (isLocal) {
      return new ComfyClientError(
        "short_video.tunnel_down",
        "SSH tunnel is not running. Open the tunnel, then retry.",
        true
      );
    }
    return new ComfyClientError(
      "short_video.comfy_unreachable",
      "ComfyUI is not responding on the Pod.",
      true
    );
  }
  return new ComfyClientError(
    "short_video.comfy_unreachable",
    "ComfyUI is not responding on the Pod.",
    true
  );
}

export async function comfyRequest(
  path: string,
  init: RequestInit = {},
  deps: ComfyClientDeps = {}
): Promise<Response> {
  const base = resolveComfyBaseUrl();
  const url = `${base}${path.startsWith("/") ? path : `/${path}`}`;
  const fetchImpl = deps.fetchImpl ?? fetch;
  try {
    return await fetchImpl(url, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw classifyFetchFailure(err, base);
  }
}

export async function fetchSystemStats(
  deps: ComfyClientDeps = {}
): Promise<ComfySystemStats> {
  const res = await comfyRequest("/system_stats", { method: "GET" }, deps);
  if (!res.ok) {
    throw new ComfyClientError(
      "short_video.comfy_unreachable",
      "ComfyUI is not responding on the Pod.",
      true
    );
  }
  return (await res.json()) as ComfySystemStats;
}

export async function uploadImage(
  input: { bytes: Buffer; fileName: string; mimeType: string },
  deps: ComfyClientDeps = {}
): Promise<string> {
  const form = new FormData();
  const blob = new Blob([new Uint8Array(input.bytes)], {
    type: input.mimeType || "image/png",
  });
  form.append("image", blob, input.fileName);
  form.append("overwrite", "true");
  form.append("type", "input");
  const res = await comfyRequest(
    "/upload/image",
    { method: "POST", body: form },
    deps
  );
  if (!res.ok) {
    throw new ComfyClientError(
      "short_video.comfy_upload_failed",
      `ComfyUI image upload failed (${res.status})`,
      true
    );
  }
  const data = (await res.json()) as { name?: string };
  const name = data.name?.trim();
  if (!name) {
    throw new ComfyClientError(
      "short_video.comfy_upload_failed",
      "ComfyUI image upload returned no filename",
      true
    );
  }
  return name;
}

export async function queuePrompt(
  workflow: Record<string, unknown>,
  deps: ComfyClientDeps = {}
): Promise<string> {
  const res = await comfyRequest(
    "/prompt",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: workflow }),
    },
    deps
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ComfyClientError(
      "short_video.comfy_prompt_rejected",
      text.slice(0, 400) || `ComfyUI /prompt rejected (${res.status})`,
      false
    );
  }
  const data = (await res.json()) as { prompt_id?: string };
  const id = data.prompt_id?.trim();
  if (!id) {
    throw new ComfyClientError(
      "short_video.comfy_prompt_rejected",
      "ComfyUI /prompt returned no prompt_id",
      true
    );
  }
  return id;
}

export async function fetchHistory(
  promptId: string,
  deps: ComfyClientDeps = {}
): Promise<ComfyHistoryEntry | null> {
  const res = await comfyRequest(
    `/history/${encodeURIComponent(promptId)}`,
    { method: "GET" },
    deps
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new ComfyClientError(
      "short_video.comfy_history_failed",
      `ComfyUI /history failed (${res.status})`,
      true
    );
  }
  const data = (await res.json()) as Record<string, ComfyHistoryEntry>;
  if (!data || Object.keys(data).length === 0) return null;
  return data[promptId] ?? Object.values(data)[0] ?? null;
}

export async function fetchQueue(
  deps: ComfyClientDeps = {}
): Promise<{ running: unknown[]; pending: unknown[] }> {
  const res = await comfyRequest("/queue", { method: "GET" }, deps);
  if (!res.ok) {
    throw new ComfyClientError(
      "short_video.comfy_queue_failed",
      `ComfyUI /queue failed (${res.status})`,
      true
    );
  }
  const data = (await res.json()) as {
    queue_running?: unknown[];
    queue_pending?: unknown[];
  };
  return {
    running: data.queue_running ?? [],
    pending: data.queue_pending ?? [],
  };
}

export function firstOutputFile(
  entry: ComfyHistoryEntry
): ComfyViewFile | null {
  const outputs = entry.outputs ?? {};
  for (const node of Object.values(outputs)) {
    const files = [...(node.gifs ?? []), ...(node.videos ?? [])];
    const hit = files.find((f) => f.filename);
    if (hit) return hit;
  }
  return null;
}

export async function viewFile(
  file: ComfyViewFile,
  deps: ComfyClientDeps = {}
): Promise<Buffer> {
  const params = new URLSearchParams();
  params.set("filename", file.filename ?? "");
  if (file.subfolder) params.set("subfolder", file.subfolder);
  params.set("type", file.type || "output");
  const res = await comfyRequest(`/view?${params.toString()}`, { method: "GET" }, deps);
  if (!res.ok) {
    throw new ComfyClientError(
      "short_video.comfy_view_failed",
      `ComfyUI /view failed (${res.status})`,
      true
    );
  }
  return Buffer.from(await res.arrayBuffer());
}

export function queueContainsPromptId(
  queue: { running: unknown[]; pending: unknown[] },
  promptId: string
): "running" | "pending" | null {
  const inBucket = (bucket: unknown[]): boolean =>
    bucket.some((item) => JSON.stringify(item).includes(promptId));
  if (inBucket(queue.running)) return "running";
  if (inBucket(queue.pending)) return "pending";
  return null;
}
