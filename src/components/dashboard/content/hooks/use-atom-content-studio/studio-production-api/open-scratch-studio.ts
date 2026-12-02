export type OpenScratchStudioClientResult =
  | { ok: true; atomId: string; studioPath: string }
  | { ok: false; error: string };

export async function openScratchStudioRequest(input: {
  sourceAtomId: string;
}): Promise<OpenScratchStudioClientResult> {
  const res = await fetch("/api/brain/content/production/scratch-studio", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ atomId: input.sourceAtomId }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    atomId?: string;
    studioPath?: string;
  };
  if (!res.ok || !data.ok || !data.atomId?.trim() || !data.studioPath?.trim()) {
    return {
      ok: false,
      error: data.error ?? "Could not open a blank Studio",
    };
  }
  return {
    ok: true,
    atomId: data.atomId.trim(),
    studioPath: data.studioPath.trim(),
  };
}
