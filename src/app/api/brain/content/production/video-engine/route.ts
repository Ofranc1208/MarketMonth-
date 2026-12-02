import { NextResponse } from "next/server";

import {
  VIDEO_ENGINE_IDS,
  resolveDefaultVideoEngineId,
} from "@/brain/render/video-engines";
import { requireApiSession } from "@/lib/auth/require-api-session";

export const runtime = "nodejs";

/** GET — startup default engine. No secrets. */
export async function GET() {
  const session = await requireApiSession();
  if (!session.ok) {
    return NextResponse.json(
      { ok: false, error: session.error },
      { status: session.status }
    );
  }
  return NextResponse.json({
    ok: true,
    defaultProvider: resolveDefaultVideoEngineId() ?? "runpod-comfy",
    allowlist: VIDEO_ENGINE_IDS,
  });
}
