import type { ContentDirectionsApiResponse } from "../../types";
import type { RequestDirectionsArgs } from "./types";

import {
  buildContentDirectionsRequest,
  type BuildRequestResult,
} from "../../build-content-directions-request";
import { summarizeExtraContext } from "@/brain/content/handoff";

export type BuiltDirectionsRequest = BuildRequestResult;

export function buildDirectionsRequestBody(input: {
  domain: string;
  args: RequestDirectionsArgs;
  topicDraft: string;
}): BuiltDirectionsRequest {
  const built = buildContentDirectionsRequest({
    domain: input.domain,
    mode: input.args.mode,
    topic:
      input.args.generationReason === "regenerate"
        ? input.args.lockedMasterTopic
        : input.args.selectedTopicContext?.masterTitle ??
          (input.args.mode === "manual" ? input.topicDraft : undefined),
    topicCategory: input.args.topicCategory,
    contextState: input.args.contextState,
    generationReason: input.args.generationReason,
    parentGenerationId: input.args.parentGenerationId ?? undefined,
    lockedMasterTopic: input.args.lockedMasterTopic,
    selectedTopicContext: input.args.selectedTopicContext,
  });
  if (!built.ok) {
    return { ok: false, error: built.error };
  }
  return { ok: true, body: built.body };
}

export function extraContextSummaryFromBody(
  body: { extraContext?: { text?: string } }
): string | undefined {
  return body.extraContext?.text
    ? summarizeExtraContext(body.extraContext.text)
    : undefined;
}

export async function postContentDirections(input: {
  body: unknown;
  signal: AbortSignal;
}): Promise<{ response: Response; data: ContentDirectionsApiResponse }> {
  const response = await fetch("/api/brain/content-directions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input.body),
    signal: input.signal,
  });
  const data = (await response.json()) as ContentDirectionsApiResponse;
  return { response, data };
}
