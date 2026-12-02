import { NextResponse } from "next/server";

import { openScratchStudio } from "@/brain/use-cases/open-scratch-studio";

import { requireProductionAuthContext } from "../auth-context";

export const runtime = "nodejs";

/**
 * POST — development testing shortcut.
 * Body: { atomId } (the current locked project).
 * Mints a new locked atom + blank Short slate. Never mutates the source.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const raw = body as { atomId?: string };
  const atomId = raw.atomId?.trim();
  if (!atomId) {
    return NextResponse.json(
      { ok: false, error: "atomId is required" },
      { status: 400 }
    );
  }

  const auth = await requireProductionAuthContext({
    request,
    atomId,
    rateLimitAction: "brain.content.production.scratch_studio",
  });
  if (!auth.ok) return auth.response;

  const outcome = await openScratchStudio({
    sourceAtomId: atomId,
    companyIdHint: auth.companyId,
  });

  if (!outcome.ok) {
    return NextResponse.json(
      { ok: false, error: outcome.error },
      { status: outcome.status }
    );
  }

  return NextResponse.json({
    ok: true,
    atomId: outcome.atomId,
    sourceAtomId: outcome.sourceAtomId,
    studioPath: outcome.studioPath,
  });
}
