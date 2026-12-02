import { NextResponse } from "next/server";

import { acceptYouTubeShortSavedSceneMotion } from "@/brain/channels/youtube-short/youtube-short-service";

import { requireProductionAuthContext } from "../auth-context";

export const runtime = "nodejs";

/**
 * POST — record or withdraw operator approval of an existing motion clip
 * against the scene's current still + motion prompt.
 * Body: { atomId, sceneId, formatId?: "youtube_short", accepted?: boolean }
 * Generates nothing; no provider call.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "Invalid JSON body",
        code: "short_video.invalid_request",
      },
      { status: 400 }
    );
  }

  const raw = body as {
    atomId?: string;
    formatId?: string;
    sceneId?: string;
    accepted?: boolean;
  };

  const atomId = raw.atomId?.trim();
  const sceneId = raw.sceneId?.trim();
  if (!atomId || !sceneId) {
    return NextResponse.json(
      {
        ok: false,
        error: "atomId and sceneId are required",
        code: "short_video.invalid_request",
      },
      { status: 400 }
    );
  }
  if (raw.formatId != null && raw.formatId !== "youtube_short") {
    return NextResponse.json(
      {
        ok: false,
        error: "Only youtube_short scene video is supported",
        code: "short_video.invalid_request",
      },
      { status: 400 }
    );
  }

  const auth = await requireProductionAuthContext({
    request,
    atomId,
    rateLimitAction: "brain.content.production.accept_scene_motion",
  });
  if (!auth.ok) return auth.response;

  const outcome = await acceptYouTubeShortSavedSceneMotion({
    atomId,
    formatId: "youtube_short",
    sceneId,
    companyIdHint: auth.companyId,
    accepted: raw.accepted !== false,
  });

  if (!outcome.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: outcome.error,
        code: outcome.code,
        bundle: outcome.bundle,
      },
      { status: outcome.status }
    );
  }

  return NextResponse.json({
    ok: true,
    atomId: outcome.atomId,
    sceneId: outcome.sceneId,
    video: outcome.video,
    bundle: outcome.bundle,
    message: outcome.message,
  });
}
