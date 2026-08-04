import type { SceneEditFields } from "../types";

export type IngestCharacterHint = {
  name?: string;
  identityPrompt?: string;
  continuityPrompt?: string;
};

export type IngestScenePromptResult =
  | {
      ok: true;
      extracted: SceneEditFields;
      /** Absent when CHARACTER was not in the paste — preserve profile. */
      character?: IngestCharacterHint;
    }
  | { ok: false; error: string };

export async function ingestScenePromptRequest(input: {
  atomId: string;
  sceneId: string;
  prompt: string;
}): Promise<IngestScenePromptResult> {
  const res = await fetch("/api/brain/content/production/ingest-scene-prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      atomId: input.atomId,
      formatId: "youtube_short",
      sceneId: input.sceneId,
      prompt: input.prompt,
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    extracted?: SceneEditFields;
    character?: IngestCharacterHint;
  };
  if (!res.ok || !data.ok || !data.extracted) {
    return {
      ok: false,
      error: data.error ?? "Could not extract scene fields",
    };
  }
  return {
    ok: true,
    extracted: data.extracted,
    ...(data.character ? { character: data.character } : {}),
  };
}
