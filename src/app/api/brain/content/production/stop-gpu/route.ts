import { NextResponse } from "next/server";

import { stopRunpodGpuForAtom } from "@/brain/channels/youtube-short/stop-runpod-gpu";
import { createAtomRepository } from "@/brain/store";
import { requireCompanyAccess } from "@/lib/auth/company-access";
import { requireApiSession } from "@/lib/auth/require-api-session";

export const runtime = "nodejs";

/**
 * POST — stop the RunPod GPU if no scene video is running.
 * Body: { atomId }
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body", code: "short_video.invalid_request" },
      { status: 400 }
    );
  }
  const atomId =
    typeof body === "object" && body && "atomId" in body
      ? String((body as { atomId?: string }).atomId ?? "").trim()
      : "";
  if (!atomId) {
    return NextResponse.json(
      { ok: false, error: "atomId is required", code: "short_video.invalid_request" },
      { status: 400 }
    );
  }

  const session = await requireApiSession();
  if (!session.ok) {
    return NextResponse.json(
      { ok: false, error: session.error, code: "short_video.unauthenticated" },
      { status: session.status }
    );
  }
  const stored = await createAtomRepository().findLatestByAtomId(atomId);
  if (!stored) {
    return NextResponse.json(
      { ok: false, error: "Atom not found", code: "short_video.atom_not_found" },
      { status: 404 }
    );
  }
  const access = await requireCompanyAccess(session.userId, stored.company_id);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, error: access.error, code: "short_video.unauthenticated" },
      { status: access.status }
    );
  }

  const outcome = await stopRunpodGpuForAtom(atomId);
  if (!outcome.ok) {
    return NextResponse.json(
      { ok: false, error: outcome.error, code: outcome.code },
      { status: outcome.status }
    );
  }
  return NextResponse.json({
    ok: true,
    message: outcome.message,
    podId: outcome.podId,
  });
}
