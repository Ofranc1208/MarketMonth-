import type {
  IdeaLabInspectResult,
  IdeaLabRun,
} from "@/brain/evaluation/idea-lab.types";

export type FetchLabInspectResult =
  | { ok: true; inspect: IdeaLabInspectResult }
  | { ok: false; error: string };

export async function fetchLabInspect(): Promise<FetchLabInspectResult> {
  const res = await fetch("/api/dev/brain/idea-lab/generate");
  const data = (await res.json()) as {
    ok: boolean;
    inspect?: IdeaLabInspectResult;
    error?: string;
  };
  if (!data.ok || !data.inspect) {
    return { ok: false, error: data.error ?? "Inspect failed" };
  }
  return { ok: true, inspect: data.inspect };
}

export type FetchLabRunsResult =
  | { ok: true; runs: IdeaLabRun[] }
  | { ok: false };

export async function fetchLabRuns(): Promise<FetchLabRunsResult> {
  const res = await fetch("/api/dev/brain/idea-lab/runs");
  const data = (await res.json()) as { ok: boolean; runs?: IdeaLabRun[] };
  if (data.ok && data.runs) {
    return { ok: true, runs: data.runs };
  }
  return { ok: false };
}

export type ResetLabHistoryResult =
  | { ok: true }
  | { ok: false; error: string };

export async function resetLabHistoryRequest(): Promise<ResetLabHistoryResult> {
  const res = await fetch("/api/dev/brain/idea-lab/runs", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "reset_lab_history" }),
  });
  const data = (await res.json()) as { ok: boolean; error?: string };
  if (!data.ok) {
    return { ok: false, error: data.error ?? "Reset Lab History failed" };
  }
  return { ok: true };
}
